"""Bzzoiro Sports Data (BSD) client: sports.bzzoiro.com/api/v2.

Free plan: 7,500 requests a day, resetting at midnight UTC; over it the API answers 429
with Retry-After. Auth is one token in the Authorization header. List endpoints take
limit (max 200) and offset and answer {count, next, previous, results}.
"""

import re
import time
from collections.abc import Iterator

import httpx

from mercato.config import settings

BASE_URL = "https://sports.bzzoiro.com/api/v2/"
RETRY_STATUS = {429, 500, 502, 503, 504}
RETRY_WAITS = (5, 20)
PAGE = 200

# The top five as BSD names them, matched exactly ("2. Bundesliga" must not match)
TOP5 = {  # Transfermarkt code: (BSD names, country)
    "GB1": ({"premier league"}, "england"),
    "ES1": ({"laliga", "la liga", "primera division"}, "spain"),
    "IT1": ({"serie a"}, "italy"),
    "L1": ({"bundesliga"}, "germany"),
    "FR1": ({"ligue 1"}, "france"),
}


class BudgetExceeded(RuntimeError):
    pass


class Bsd:
    def __init__(self, key: str | None = None, budget: int = 7000, min_interval: float = 0.12,
                 transport: httpx.BaseTransport | None = None):
        key = key or settings.bzzoiro_key
        if not key:
            raise RuntimeError("BZZOIRO_KEY not set")
        self.client = httpx.Client(base_url=BASE_URL, transport=transport, timeout=30,
                                   headers={"Authorization": f"Token {key}",
                                            "User-Agent": "mercato (+https://mercato.kanishka-sarkar.com)"})
        self.budget = budget
        self.min_interval = min_interval
        self.requests_made = 0
        self._last = 0.0

    def get(self, path: str, **params) -> dict:
        params = {k: v for k, v in params.items() if v is not None}
        for wait in (*RETRY_WAITS, None):
            if self.requests_made >= self.budget:
                raise BudgetExceeded(f"run budget of {self.budget} requests used")
            gap = self.min_interval - (time.monotonic() - self._last)
            if gap > 0:
                time.sleep(gap)
            try:
                resp = self.client.get(path.lstrip("/"), params=params)
            except httpx.TransportError:
                if wait is None:
                    raise
                time.sleep(wait)
                continue
            finally:
                self._last = time.monotonic()
                self.requests_made += 1
            if resp.status_code in RETRY_STATUS and wait is not None:
                retry_after = resp.headers.get("retry-after")
                if resp.status_code == 429 and retry_after and float(retry_after) > 120:
                    raise BudgetExceeded("daily limit reached")  # resets at midnight UTC
                time.sleep(float(retry_after) if retry_after else wait)
                continue
            if resp.status_code == 404:
                return {}
            resp.raise_for_status()
            return resp.json()
        raise RuntimeError("unreachable")

    def pages(self, path: str, **params) -> Iterator[dict]:
        """Every row of a list endpoint, following limit/offset."""
        offset = 0
        while True:
            body = self.get(path, limit=PAGE, offset=offset, **params)
            rows = body.get("results") or []
            yield from rows
            offset += len(rows)
            if not body.get("next") or not rows:
                return


def season_start(name: str) -> int | None:
    """'Premier League 26/27' -> 2026, 'Division 1 99/00' -> 1999, 'Ligue 1 2026/2027' -> 2026."""
    m = re.search(r"(\d{2,4})/(\d{2,4})\s*$", name or "")
    if not m:
        return None
    a = int(m.group(1))
    if a < 100:
        a += 2000 if a < 70 else 1900
    return a


def top5_leagues(leagues: list[dict]) -> dict[str, int]:
    """Transfermarkt code -> BSD league id, by exact name and country."""
    out: dict[str, int] = {}
    for lg in leagues:
        if lg.get("is_women"):
            continue
        name, country = (lg.get("name") or "").strip().lower(), (lg.get("country") or "").lower()
        for code, (names, want) in TOP5.items():
            if name in names and country == want and code not in out:
                out[code] = lg["id"]
    return out


def league_seasons(api: Bsd, league_id: int) -> dict[int, int]:
    """Start year -> BSD season id for one league."""
    body = api.get(f"leagues/{league_id}/seasons/")
    rows = body.get("results") or body.get("seasons") or (body if isinstance(body, list) else [])
    out = {}
    for s in rows:
        y = season_start(s.get("name", ""))
        if y is not None and y not in out:
            out[y] = s["id"]
    return out
