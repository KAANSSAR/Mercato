"""API-Football client with a hard daily request budget.

Free tier: 100 requests a day, 10 a minute, resets at midnight UTC.
"""

import json
import time
from pathlib import Path

import httpx

from mercato.config import settings

BASE_URL = "https://v3.football.api-sports.io"
# API-Sports' edge now and then answers a GitHub runner with 403 (or 429/5xx) for a
# request that works a minute later, so those get a couple of retries before failing.
RETRY_STATUS = {403, 429, 500, 502, 503, 504}
RETRY_WAITS = (5, 20)  # seconds before the 2nd and 3rd attempt
CACHE_DIR = Path("data/api_cache")


class BudgetExceeded(RuntimeError):
    pass


class PlanRestricted(RuntimeError):
    """The current plan can't reach this season or endpoint."""


class ApiFootball:
    def __init__(self, key: str | None = None, budget: int | None = None,
                 transport: httpx.BaseTransport | None = None):
        self.client = httpx.Client(
            base_url=BASE_URL,
            transport=transport,
            headers={"x-apisports-key": key or settings.api_football_key},
            timeout=30,
        )
        self.budget = budget if budget is not None else settings.daily_request_budget
        self.requests_made = 0
        self.remaining_today: int | None = None
        self._last_call = 0.0
        self.min_interval = settings.api_min_interval

    def get(self, path: str, **params) -> dict:
        if self.requests_made >= self.budget:
            raise BudgetExceeded(f"Run budget of {self.budget} requests used")
        if self.remaining_today is not None and self.remaining_today <= 0:
            raise BudgetExceeded("API reports 0 requests left today")

        # Stay under 10 a minute
        wait = self.min_interval - (time.monotonic() - self._last_call)
        if wait > 0:
            time.sleep(wait)

        resp = self._send(f"/{path}", params)
        self._last_call = time.monotonic()
        self.requests_made += 1

        left = resp.headers.get("x-ratelimit-requests-remaining")
        if left is not None:
            self.remaining_today = int(left)

        resp.raise_for_status()
        body = resp.json()
        errors = body.get("errors")
        if errors:
            if isinstance(errors, dict) and "plan" in errors:
                raise PlanRestricted(errors["plan"])
            if isinstance(errors, dict) and "requests" in errors:  # daily limit reached
                self.remaining_today = 0
                raise BudgetExceeded(errors["requests"])
            raise RuntimeError(f"API-Football error on {path}: {errors}")
        return body

    def _send(self, url: str, params: dict) -> httpx.Response:
        """One GET, retried on the edge's passing refusals and on network errors."""
        for wait in (*RETRY_WAITS, None):
            try:
                resp = self.client.get(url, params=params)
                if resp.status_code not in RETRY_STATUS or wait is None:
                    return resp
                print(f"API-Football {url}: HTTP {resp.status_code}, retrying in {wait}s", flush=True)
            except httpx.TransportError as e:
                if wait is None:
                    raise
                print(f"API-Football {url}: {e!r}, retrying in {wait}s", flush=True)
            time.sleep(wait)
        raise AssertionError("unreachable")

    def cached(self, path: str, refresh: bool = False, **params) -> dict:
        """GET with an on-disk cache, so interrupted jobs resume without re-spending requests."""
        key = "_".join(f"{k}-{v}" for k, v in sorted(params.items())) or "all"
        file = CACHE_DIR / path.replace("/", "_") / f"{key}.json"
        if file.exists() and not refresh:
            return json.loads(file.read_text())
        body = self.get(path, **params)
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(json.dumps(body))
        return body

    # Endpoints we use
    def fixtures_by_date(self, date: str) -> list[dict]:
        return self.get("fixtures", date=date)["response"]

    def fixture_players(self, fixture_id: int) -> list[dict]:
        return self.get("fixtures/players", fixture=fixture_id)["response"]

    def fixture_statistics(self, fixture_id: int) -> list[dict]:
        return self.get("fixtures/statistics", fixture=fixture_id)["response"]

    def standings(self, league: int, season: int) -> list[dict]:
        return self.get("standings", league=league, season=season)["response"]

    def status(self) -> dict:
        """Account status. Does not count against the daily quota."""
        resp = self._send("/status", {})
        resp.raise_for_status()
        body = resp.json()
        # a bad or revoked key comes back as errors plus an empty list, not a status
        if body.get("errors") or not isinstance(body.get("response"), dict):
            raise RuntimeError(f"API-Football rejected the request: {body.get('errors')}. "
                               "Check API_FOOTBALL_KEY in .env (and the GitHub secret).")
        return body["response"]
