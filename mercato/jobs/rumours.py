"""Transfer rumours from football news feeds, read by an AI into rows.

    uv run python -m mercato.jobs.rumours           # read new articles, save what they report
    uv run python -m mercato.jobs.rumours --dry     # read and print, save nothing

1. pulls the RSS feeds in FEEDS (one per top-five league, two English)
2. keeps the articles not read before that look like transfer stories
3. sends their headline and summary, 20 at a time, to Gemini (GEMINI_API_KEY, free tier),
   which returns each move reported: player, from, to, loan or permanent, stage, fee
4. matches players and clubs to ours and saves one row per move (rumour_reports)

The view `rumours` groups reports on the same move and scores how likely it is. Only facts
and a link are kept, never the article's own words: the headline and summary go to the AI
and are dropped.
"""

import html
import json
import re
import sys
import time
import xml.etree.ElementTree as ET
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime

import httpx

from mercato.config import settings
from mercato.mapping.names import club_similarity, player_key, player_similarity

# Feeds that publish transfer news for each league, checked to load on 20 Dec 2026 (Get
# French Football News turns away scripts, so Ligue 1 comes through the others)
FEEDS = {
    "TEAMtalk": "https://www.teamtalk.com/feed",
    "Football365": "https://www.football365.com/feed",
    "Football España": "https://www.football-espana.net/feed",
    "Football Italia": "https://football-italia.net/feed/",
    "Bulinews": "https://bulinews.com/rss.xml",
}
# Gemini's free tier: a handful of requests a minute, so a pause between batches
MODEL = "gemini-flash-latest"
# when the model above is overloaded or gone, the next of these that the API still lists
FALLBACKS = ("gemini-flash-lite-latest", "gemini-3-flash", "gemini-2.5-flash", "gemini-2.5-flash-lite")
BATCH = 20
PAUSE_S = 7.0
MAX_CALLS = 25
# Rough rates for fees reported in other currencies
TO_EUR = {"EUR": 1.0, "GBP": 1.17, "USD": 0.92, "CHF": 1.06}
STAGES = ("interest", "talks", "bid", "agreed", "done", "denied")
KINDS = ("permanent", "loan", "free", "extension", "unknown")
# A cheap filter before the AI: most of a feed is match reports and quotes
TRANSFER_WORDS = re.compile(
    r"\b(transfer|sign|signing|signs|bid|loan|target|deal|interest|eye|eyes|offer|talks|"
    r"contract|swap|wants?|linked|links|chase|pursuit|fee|agree|agreed|join|joins|exit|"
    r"departure|move|moves|clause|approach|scout|scouting|race|battle|sell|sale|buy|"
    r"medical|here we go|extension|renew)", re.IGNORECASE)
PLAYER_MATCH = 88.0
CLUB_MATCH = 85.0


# ---------------------------------------------------------------- feeds

def clean(s: str | None) -> str:
    """Unescape twice (feeds put entities inside CDATA) and drop tags and spare space."""
    s = html.unescape(html.unescape(s or ""))
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def parse_feed(xml: str, outlet: str) -> list[dict]:
    """RSS 2.0 items as {url, outlet, published, title, summary}."""
    root = ET.fromstring(xml)
    out = []
    for it in root.iter("item"):
        url = (it.findtext("link") or "").strip()
        if not url:
            continue
        pub = it.findtext("pubDate")
        try:
            published = parsedate_to_datetime(pub).astimezone(UTC) if pub else None
        except (TypeError, ValueError):
            published = None
        out.append({"url": url, "outlet": outlet, "published": published,
                    "title": clean(it.findtext("title")),
                    "summary": clean(it.findtext("description"))[:600]})
    return out


def looks_like_transfer(item: dict) -> bool:
    return bool(TRANSFER_WORDS.search(item["title"] + " " + item["summary"]))


def fetch_feeds(client: httpx.Client) -> tuple[list[dict], dict]:
    items, status = [], {}
    for outlet, url in FEEDS.items():
        try:
            r = client.get(url, follow_redirects=True, timeout=30)
            r.raise_for_status()
            got = parse_feed(r.text, outlet)
            items += got
            status[outlet] = len(got)
        except (httpx.HTTPError, ET.ParseError) as e:
            status[outlet] = f"failed: {type(e).__name__}"
    return items, status


# ---------------------------------------------------------------- the AI

PROMPT = """You read football news items and list the transfer moves they report.

For each item, list every specific player whose move to another club is reported as
possible, in progress, done or denied (including loans and contract extensions). One entry
per player and destination club: if three clubs want him, three entries. Skip items with
no specific move (match reports, quotes, injuries, managers, lists of "targets" with no
club named).

Fields:
- player: his full name as usually written in English ("Martin Baturina", "Kylian Mbappé")
- from_club: his current club, full common English name ("Tottenham Hotspur",
  "Paris Saint-Germain", "Bayern Munich"), or null if not given
- to_club: the club he may join, same style, or null for a contract extension at his club
  or when no club is named
- kind: permanent, loan, free (contract running out), extension, or unknown
- stage, the furthest the item says it has got:
  interest (eyeing, monitoring, linked, keen, offered to them), talks (in talks, opened
  negotiations, made contact), bid (offer or bid made or rejected), agreed (fee or terms
  agreed, medical booked, "here we go"), done (officially signed or announced),
  denied (the club or player rules it out)
- fee_m: the transfer fee in millions as reported (a range: its middle), or null. Never
  wages or release clauses unless the clause is the reported fee.
- currency: EUR, GBP, USD or CHF for fee_m (null if no fee)

Use only what the item says. Return JSON: [{"item": <number>, "moves": [...]}], one
object per item, an empty list for items with no moves.

Items:
"""

SCHEMA = {
    "type": "ARRAY",
    "items": {"type": "OBJECT", "properties": {
        "item": {"type": "INTEGER"},
        "moves": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
            "player": {"type": "STRING"},
            "from_club": {"type": "STRING", "nullable": True},
            "to_club": {"type": "STRING", "nullable": True},
            "kind": {"type": "STRING", "enum": list(KINDS)},
            "stage": {"type": "STRING", "enum": list(STAGES)},
            "fee_m": {"type": "NUMBER", "nullable": True},
            "currency": {"type": "STRING", "nullable": True},
        }, "required": ["player", "kind", "stage"]}},
    }, "required": ["item", "moves"]},
}


class Gemini:
    def __init__(self, key: str, client: httpx.Client):
        self.key, self.client, self.calls = key, client, 0
        self.model = MODEL
        self._others: list[str] | None = None

    def ask(self, batch: list[dict]) -> list[dict]:
        text = PROMPT + "\n".join(
            f"[{i}] ({b['outlet']}) {b['title']}. {b['summary']}" for i, b in enumerate(batch))
        return self.json(text, SCHEMA) or []

    def others(self) -> list[str]:
        """Models to switch to: FALLBACKS the API still offers, then any other Flash model it
        lists (names change as Google retires versions)."""
        if self._others is None:
            try:
                r = self.client.get("https://generativelanguage.googleapis.com/v1beta/models",
                                    params={"pageSize": 200}, headers={"x-goog-api-key": self.key}, timeout=30)
                r.raise_for_status()
                listed = [m["name"].removeprefix("models/") for m in r.json().get("models", [])
                          if "generateContent" in m.get("supportedGenerationMethods", [])]
            except (httpx.HTTPError, ValueError, KeyError):
                listed = list(FALLBACKS)
            # plain Flash models only (gemini-3.6-flash, gemini-flash-lite-latest), newest first;
            # no previews or special-purpose variants
            plain = re.compile(r"^gemini-(\d+(\.\d+)?-flash(-lite)?|flash(-lite)?-latest)$")
            flash = sorted((m for m in listed if plain.match(m)), reverse=True)
            self._others = [m for m in FALLBACKS if m in listed] + [m for m in flash if m not in FALLBACKS]
        return [m for m in self._others if m != self.model]

    def switch(self) -> bool:
        """Move to the next model; False when there's none left to try."""
        nxt = self.others()
        if not nxt:
            return False
        print(f"  (switching AI model from {self.model} to {nxt[0]})", flush=True)
        self._others.remove(nxt[0])
        self.model = nxt[0]
        return True

    def json(self, text: str, schema: dict):
        """One request: the prompt in, JSON matching the schema out (None if it never came)."""
        body = {"contents": [{"parts": [{"text": text}]}],
                "generationConfig": {"temperature": 0, "responseMimeType": "application/json",
                                     "responseSchema": schema}}
        r = None
        for attempt in range(5):
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
            try:
                r = self.client.post(url, json=body, headers={"x-goog-api-key": self.key}, timeout=120)
            except httpx.TransportError:
                if attempt == 4:
                    raise
                time.sleep(10 * (attempt + 1))  # a dropped connection: wait and try again
                continue
            self.calls += 1
            if r.status_code == 404:  # this model is gone
                if self.switch():
                    continue
                break
            if r.status_code == 429:
                # the free tier's quotas are per model. Out for the day: waiting won't help, so
                # move to another model. Out for the minute: wait, and switch if that keeps failing.
                daily = "PerDay" in r.text or "per day" in r.text.lower()
                if (daily or attempt >= 2) and self.switch():
                    continue
                if daily:
                    break
                time.sleep(30 * (attempt + 1))
                continue
            if r.status_code in (500, 503):
                # Google's side is busy: wait once, then try another model
                if attempt >= 1 and self.switch():
                    continue
                time.sleep(15 * (attempt + 1))
                continue
            r.raise_for_status()
            parts = r.json()["candidates"][0]["content"]["parts"]
            return json.loads("".join(p.get("text", "") for p in parts))
        if r is not None:
            r.raise_for_status()
        return None


# ---------------------------------------------------------------- matching

def fee_eur(m: dict) -> float | None:
    f, cur = m.get("fee_m"), (m.get("currency") or "EUR").upper()
    if f is None or not 0 < float(f) < 400:
        return None
    return round(float(f) * TO_EUR.get(cur, 1.0) * 1e6, -5)


def best_club(name: str | None, clubs: list[tuple[int, str]]) -> int | None:
    if not name:
        return None
    scored = sorted(((club_similarity(name, n), cid) for cid, n in clubs), reverse=True)
    return scored[0][1] if scored and scored[0][0] >= CLUB_MATCH else None


def best_player(name: str, from_id: int | None, players: dict[str, list[dict]]) -> int | None:
    """Our player by name. With namesakes, the one at the club the article names, else the
    one still in the top five, else nobody."""
    toks = player_key(name).split()
    if not toks:
        return None
    pool = {p["mercato_id"]: p for t in toks if len(t) >= 3 for p in players.get(t, [])}
    hits = [p for p in pool.values() if player_similarity(name, p["name"]) >= PLAYER_MATCH]
    if len(hits) > 1 and from_id:
        hits = [p for p in hits if p["club_id"] == from_id] or hits
    if len(hits) > 1:
        hits = [p for p in hits if p["current_top5"]] or hits
    return hits[0]["mercato_id"] if len(hits) == 1 else None


def to_rows(item: dict, moves: list[dict], clubs, players) -> list[dict]:
    rows, seen = [], set()
    for m in moves:
        name = (m.get("player") or "").strip()
        if not name:
            continue
        stage = m.get("stage") if m.get("stage") in STAGES else "interest"
        kind = m.get("kind") if m.get("kind") in KINDS else "unknown"
        frm, to = m.get("from_club") or None, m.get("to_club") or None
        from_id, to_id = best_club(frm, clubs), best_club(to, clubs)
        if to_id and to_id == from_id and kind != "extension":
            continue  # a misread: moving to the club he's at
        if not to and kind != "extension":
            continue  # "could leave" with nowhere named: not a move we can show
        key = (name, to or "")
        if key in seen:
            continue
        seen.add(key)
        rows.append({"url": item["url"], "outlet": item["outlet"], "published": item["published"],
                     "player_name": name, "mercato_id": best_player(name, from_id, players),
                     "from_club": frm, "from_club_id": from_id, "to_club": to, "to_club_id": to_id,
                     "kind": kind, "stage": stage, "fee_eur": fee_eur(m)})
    return rows


# ---------------------------------------------------------------- run

def load_lookup(conn):
    with conn.cursor() as cur:
        cur.execute("select id, name from clubs")
        clubs = cur.fetchall()
        cur.execute("select mercato_id, name, club_id, coalesce(current_top5, false) from players")
        players: dict[str, list[dict]] = {}
        for mid, name, cid, top5 in cur.fetchall():
            p = {"mercato_id": mid, "name": name, "club_id": cid, "current_top5": top5}
            for t in set(player_key(name).split()):
                if len(t) >= 3:
                    players.setdefault(t, []).append(p)
    return clubs, players


def run(conn, dry: bool = False) -> dict:
    if not settings.gemini_api_key:
        raise RuntimeError("GEMINI_API_KEY not set")
    client = httpx.Client(headers={"User-Agent": "Mercato/1.0 (+https://mercato.kanishka-sarkar.com)"})
    items, feeds = fetch_feeds(client)
    with conn.cursor() as cur:
        cur.execute("select url from rumour_items where url = any(%s)", ([i["url"] for i in items],))
        done = {r[0] for r in cur.fetchall()}
    new = [i for i in {i["url"]: i for i in items}.values() if i["url"] not in done]
    todo = [i for i in new if looks_like_transfer(i)]
    todo.sort(key=lambda i: i["published"] or datetime.min.replace(tzinfo=UTC), reverse=True)
    todo = todo[: BATCH * MAX_CALLS]
    clubs, players = load_lookup(conn)
    ai = Gemini(settings.gemini_api_key, client)
    reports, read = [], []
    for k in range(0, len(todo), BATCH):
        batch = todo[k:k + BATCH]
        if k:
            time.sleep(PAUSE_S)
        try:
            answer = ai.ask(batch)
        except (httpx.HTTPError, json.JSONDecodeError, KeyError, IndexError) as e:
            print(f"batch {k // BATCH} failed: {type(e).__name__}: {e}"[:300])
            continue  # these items stay unread and are tried again next run
        by_item = {a.get("item"): a.get("moves") or [] for a in answer if isinstance(a, dict)}
        for i, item in enumerate(batch):
            rows = to_rows(item, by_item.get(i, []), clubs, players)
            reports += rows
            read.append({"url": item["url"], "outlet": item["outlet"],
                         "published": item["published"], "n_rumours": len(rows)})
    # skipped by the word filter: marked read so they're never looked at again
    read += [{"url": i["url"], "outlet": i["outlet"], "published": i["published"], "n_rumours": 0}
             for i in new if not looks_like_transfer(i)]
    if dry:
        for r in reports:
            print(f"{r['outlet']:<24} {r['stage']:<8} {r['player_name']} ({r['mercato_id']}): "
                  f"{r['from_club']} -> {r['to_club']} {r['fee_eur'] or ''}")
    else:
        with conn.cursor() as cur:
            cur.executemany("""insert into rumour_items (url, outlet, published, n_rumours)
                               values (%(url)s, %(outlet)s, %(published)s, %(n_rumours)s)
                               on conflict (url) do nothing""", read)
            cur.executemany("""insert into rumour_reports (url, outlet, published, player_name, mercato_id,
                                 from_club, from_club_id, to_club, to_club_id, kind, stage, fee_eur)
                               values (%(url)s, %(outlet)s, %(published)s, %(player_name)s, %(mercato_id)s,
                                 %(from_club)s, %(from_club_id)s, %(to_club)s, %(to_club_id)s, %(kind)s,
                                 %(stage)s, %(fee_eur)s)
                               on conflict (url, player_name, to_club) do nothing""", reports)
        conn.commit()
    return {"feeds": feeds, "new_items": len(new), "sent_to_ai": len(todo), "ai_calls": ai.calls,
            "model": ai.model, "reports": len(reports),
            "matched_players": sum(r["mercato_id"] is not None for r in reports)}


if __name__ == "__main__":
    from mercato.db import connect, job_run

    dry = "--dry" in sys.argv
    with connect() as conn:
        if dry:
            print(run(conn, dry=True))
        else:
            with job_run(conn, "rumours") as stats:
                result = run(conn)
                stats["requests"] = result["ai_calls"]
                stats["rows_written"] = result["reports"]
            print(result)
