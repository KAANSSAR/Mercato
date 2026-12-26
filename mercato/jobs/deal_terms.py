"""What each transfer fee is made of: fixed part, add-ons, payment years and sell-on clause.

    uv run python -m mercato.jobs.deal_terms               # look up the next deals, save them
    uv run python -m mercato.jobs.deal_terms --dry -n 5    # look up five, print, save nothing
    uv run python -m mercato.jobs.deal_terms --debug -n 3  # also print what it read and what the AI said

The headline fee in the news is usually the most a deal could cost. Clubs and reporters often
give the split ("€60m plus €15m in add-ons, paid over four years, 10% sell-on"). For each deal
this job:

1. searches the news (Bing News, then Google News) for the player, the buying club and words
   like "add-ons", plus a search aimed at the filing when a listed club is involved (Juventus,
   Benfica, Porto, Sporting, Dortmund, Ajax, the Turkish clubs, ...)
2. reads the results and the few most relevant sentences of the top articles
3. asks Gemini (GEMINI_API_KEY) for the split and where it came from, ranked by trust:
   filing > club statement > named reporter > other news
4. keeps the result only if it fits the fee we know, and only if it beats the source we had

Deals come from fee_history (the fees behind the data stories, biggest first) and from recent
moves on the transfers page. A deal with nothing found is tried again after RETRY_DAYS.
Only the numbers and a link are kept, never the articles' words.
"""

import argparse
import html
import re
import sys
import time
import xml.etree.ElementTree as ET
from datetime import UTC, datetime, timedelta
from email.utils import parsedate_to_datetime
from urllib.parse import parse_qs, quote_plus, urlparse

import httpx

from mercato.config import settings
from mercato.jobs.rumours import TO_EUR, Gemini, clean

RANK = {"filing": 1, "club": 2, "reporter": 3, "news": 4, "transfermarkt": 5}
# Sites the fetch tools may not use (declined for legal reasons), and paywalls with no text
SKIP_SITES = ("bbc.co.uk", "bbc.com", "theguardian.com", "theathletic.com", "nytimes.com")
SKIP_OUTLETS = re.compile(r"\bbbc\b|guardian|the athletic|new york times", re.IGNORECASE)
# Clubs listed on a stock exchange publish the terms; the search that finds their notice
LISTED = [
    (re.compile(r"juventus", re.IGNORECASE), '"{name}" Juventus "financial years"'),
    (re.compile(r"benfica|porto|sporting cp|sporting lisbon|sporting clube", re.IGNORECASE), '"{name}" CMVM'),
    (re.compile(r"dortmund", re.IGNORECASE), '"{name}" Borussia Dortmund "variable transfer fees"'),
    (re.compile(r"galatasaray|fenerbah|be[sş]ikta[sş]|trabzon", re.IGNORECASE), '"{name}" KAP transfer'),
    (re.compile(r"ajax", re.IGNORECASE), '"{name}" Ajax variables'),
    (re.compile(r"olympique lyon|lyonnais", re.IGNORECASE), '"{name}" OL Groupe transfert'),
    (re.compile(r"lazio|roma\b", re.IGNORECASE), '"{name}" comunicato acquisizione diritti'),
    (re.compile(r"celtic", re.IGNORECASE), '"{name}" Celtic plc transfer'),
]
PER_RUN = 60          # deals looked up per run (one AI request each, on the free tier)
RETRY_DAYS = 120      # look again at a deal with nothing found after this long
PAUSE_S = 6.0
MAX_ITEMS = 14        # search results sent to the AI per deal
ARTICLES = 4          # articles opened per deal, for their sentences about the fee
DISCOUNT = 0.06       # a year's interest, to put fees paid over several years in today's money
BROWSER = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) "
           "Chrome/131.0 Safari/537.36")
FEE_WORDS = re.compile(r"add-?ons?|bonus|bonuses|variable|instal|installment|sell-?on|"
                       r"guaranteed|fixed|upfront|up-front|potentially rising|could rise|"
                       r"€|£|\$|million|\bm\b|financial years|mais-valia|objetivos", re.IGNORECASE)

PROMPT = """You read news results about one football transfer and pull out how the fee is
made up. Only use what the results say about THIS player's move to THIS club (ignore other
players, other clubs, bids that were rejected and rumoured fees for moves that didn't
happen).

Fields (amounts in millions, in the currency given):
- found: true only if the results give at least the fixed or guaranteed part of the fee
- split_given: true only if the results separate the fixed part from add-ons (e.g. "€60m plus
  €15m in add-ons", "€100m guaranteed, rising to €116m"), or say there are no add-ons. A single
  headline figure with nothing about add-ons is NOT a split (false), even if found is true
- fixed_m: the fixed, guaranteed or upfront fee (if only one fee is given with no add-ons
  mentioned, that fee; if a fee is given "including add-ons", null)
- addons_m: the most the add-ons, bonuses or variables could add, or null if not stated
- addons_kind: realistic (appearances, qualifying for Europe, usual team success), difficult
  (winning the Champions League, the Ballon d'Or) or unknown
- instalment_years: over how many years or financial years the fee is paid, or null
- sell_on_pct: the selling club's percentage of a future sale or profit, or null
- currency: EUR, GBP, USD or CHF
- source_kind: where the most trusted of these numbers comes from:
  filing (a listed club's notice to the stock market: CMVM, KAP, Borsa Italiana, an "ad hoc"
  or "price sensitive" release), club (the club's own announcement), reporter (a named
  transfer reporter such as Fabrizio Romano, David Ornstein, Florian Plettenberg, Christian
  Falk, Matteo Moretto, Gianluca Di Marzio, Ben Jacobs), news (anything else)
- source_name: the outlet or reporter, e.g. "Benfica CMVM filing", "Fabrizio Romano"
- evidence: the numbers of the results the figures came from, most trusted first

Return JSON.
"""

SCHEMA = {"type": "OBJECT", "properties": {
    "found": {"type": "BOOLEAN"},
    "split_given": {"type": "BOOLEAN"},
    "fixed_m": {"type": "NUMBER", "nullable": True},
    "addons_m": {"type": "NUMBER", "nullable": True},
    "addons_kind": {"type": "STRING", "enum": ["realistic", "difficult", "unknown"]},
    "instalment_years": {"type": "NUMBER", "nullable": True},
    "sell_on_pct": {"type": "NUMBER", "nullable": True},
    "currency": {"type": "STRING", "nullable": True},
    "source_kind": {"type": "STRING", "enum": ["filing", "club", "reporter", "news"]},
    "source_name": {"type": "STRING", "nullable": True},
    "evidence": {"type": "ARRAY", "items": {"type": "INTEGER"}},
}, "required": ["found", "split_given", "source_kind", "evidence"]}


# ---------------------------------------------------------------- search

def short_club(name: str | None) -> str:
    """'Chelsea Football Club' -> 'Chelsea', 'FC Bayern München' -> 'Bayern München'."""
    s = re.sub(r"\b(football club|fútbol club|futbol club|fc|cf|afc|sc|ssc|ac|as|sl|sv|"
               r"calcio|1\.)\b\.?", " ", name or "", flags=re.IGNORECASE)
    return re.sub(r"\s+", " ", s).strip() or (name or "")


def queries(deal: dict) -> list[str]:
    name, to = deal["name"], short_club(deal.get("to_club"))
    year = deal["date"].year
    out = [f'"{name}" {to} fee add-ons', f'"{name}" "add-ons"', f'"{name}" {to} transfer fee {year}']
    clubs = f"{deal.get('from_club') or ''} {deal.get('to_club') or ''}"
    out += [q.format(name=name) for pat, q in LISTED if pat.search(clubs)]
    return out


def real_url(link: str) -> str:
    """Bing wraps results in a click-through link with the article in its url= parameter."""
    q = parse_qs(urlparse(link).query)
    return q["url"][0] if "url" in q else link


def parse_news(xml: str) -> list[dict]:
    root = ET.fromstring(xml)
    out = []
    for it in root.iter("item"):
        url = real_url((it.findtext("link") or "").strip())
        src = it.find("source")
        outlet = src.text if src is not None and src.text else urlparse(url).netloc
        title = clean(it.findtext("title"))
        # Google News links go through news.google.com, so check the outlet's name too
        if not url or any(s in url for s in SKIP_SITES) or SKIP_OUTLETS.search(outlet) \
                or re.search(r" - (BBC|The Guardian|The Athletic)[^-]*$", title):
            continue
        out.append({"url": url, "title": title, "summary": clean(it.findtext("description"))[:400],
                    "outlet": outlet, "published": it.findtext("pubDate")})
    return out


def search(client: httpx.Client, q: str) -> list[dict]:
    feeds = [f"https://www.bing.com/news/search?q={quote_plus(q)}&format=rss&count=20&setmkt=en-GB",
             f"https://news.google.com/rss/search?q={quote_plus(q)}&hl=en-GB&gl=GB&ceid=GB:en"]
    for url in feeds:
        try:
            r = client.get(url, follow_redirects=True, timeout=12)
            r.raise_for_status()
            items = parse_news(r.text)
        except (httpx.HTTPError, ET.ParseError):
            continue
        if items:
            return items
    return []


def fee_sentences(page: str, surname: str, limit: int = 1000) -> str:
    """The sentences of an article that are about this player's fee, at most `limit` chars."""
    page = re.sub(r"(?is)<(script|style|noscript)[^>]*>.*?</\1>", " ", page)
    text = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", page)))
    keep, size = [], 0
    for s in re.split(r"(?<=[.!?])\s+", text):
        if len(s) < 400 and FEE_WORDS.search(s) and re.search(r"\d", s) and \
                (surname.lower() in s.lower() or re.search(r"add-?on|sell-?on|instal", s, re.IGNORECASE)):
            keep.append(s)
            size += len(s)
            if size > limit:
                break
    return " ".join(keep)[:limit]


def near(published: str | None, deal_date) -> bool:
    """Was this written around the time of the deal? Stories from years later are usually about
    the player's next move (Kolo Muani's 2023 PSG fee vs his 2026 Juventus one)."""
    if not published:
        return True
    try:
        when = parsedate_to_datetime(published).date()
    except (TypeError, ValueError):
        return True
    d = deal_date.date() if hasattr(deal_date, "date") else deal_date
    return -365 <= (when - d).days <= 365


def resolve_google(items: list[dict]) -> None:
    """Google News links hide the article behind news.google.com; swap in the real address
    so the article itself can be read (and the site checked against SKIP_SITES)."""
    google = [it for it in items if "news.google.com" in it["url"]]
    if not google:
        return
    try:
        from googlenewsdecoder import GoogleDecoder

        with GoogleDecoder(timeout=10, user_agent=BROWSER) as dec:
            got = dec.decode_google_news_urls([it["url"] for it in google])
    except Exception:  # noqa: BLE001  the decoder is best effort: keep the links as they were
        return
    for it, r in zip(google, got):
        if r.get("success") and r.get("decoded_url"):
            it["url"] = r["decoded_url"]
            if any(site in it["url"] for site in SKIP_SITES):
                it["skip"] = True


def gather(client: httpx.Client, deal: dict) -> list[dict]:
    seen, items = set(), []
    for q in queries(deal):
        for it in search(client, q):
            if it["url"] not in seen:
                seen.add(it["url"])
                items.append(it)
    surname = deal["name"].split()[-1]
    items = [it for it in items if surname.lower() in (it["title"] + it["summary"]).lower()
             and near(it.get("published"), deal["date"])]
    club = short_club(deal.get("to_club")).lower()

    # results about this club's fee first, so those are the articles opened
    def rank(it: dict) -> tuple:
        text = it["title"] + " " + it["summary"]
        return (bool(club) and club in text.lower(), len(FEE_WORDS.findall(text)))
    items.sort(key=rank, reverse=True)
    items = items[:MAX_ITEMS]
    resolve_google(items[:ARTICLES])
    items = [it for it in items if not it.get("skip")]
    for it in items[:ARTICLES]:
        try:
            r = client.get(it["url"], follow_redirects=True, timeout=10)
            if r.status_code == 200 and "html" in r.headers.get("content-type", ""):
                it["detail"] = fee_sentences(r.text[:600_000], surname)
        except httpx.HTTPError:
            pass
    return items


# ---------------------------------------------------------------- the AI and checks

def ask(gemini: Gemini, deal: dict, items: list[dict]) -> dict | None:
    head = (f"Player: {deal['name']}\nFrom: {deal.get('from_club') or 'unknown'}\n"
            f"To: {deal.get('to_club') or 'unknown'}\nDate: {deal['date']:%B %Y}\n")
    if deal.get("headline_eur"):
        head += f"Reported fee: about €{deal['headline_eur'] / 1e6:.0f}m\n"
    lines = [f"[{i}] ({it['outlet']}{', ' + it['published'][5:16] if it.get('published') else ''}) "
             f"{it['title']}. {it['summary']} {it.get('detail', '')}".strip()
             for i, it in enumerate(items)]
    return gemini.json(PROMPT + "\n" + head + "\nResults:\n" + "\n".join(lines), SCHEMA)


def effective(fixed: float, addons: float | None, years: float | None) -> float:
    """Fixed fee plus half the add-ons, with fees paid over several years brought to today's
    money: equal payments, the first now."""
    n = max(1, round(years or 1))
    pv = sum(1 / (1 + DISCOUNT) ** k for k in range(n)) / n
    return fixed * pv + 0.5 * (addons or 0) * pv


def to_row(deal: dict, a: dict | None, items: list[dict]) -> dict:
    row = {"deal_key": deal["key"], "tm_player_id": deal.get("tm_id"), "mercato_id": deal.get("mercato_id"),
           "player_name": deal["name"], "to_club_name": deal.get("to_club"), "deal_date": deal["date"],
           "headline_eur": deal.get("headline_eur"), "found": False, "fixed_eur": None,
           "addons_eur": None, "addons_kind": None, "instalment_years": None, "sell_on_pct": None,
           "effective_eur": None, "source_kind": None, "source_rank": None, "source_name": None,
           "url": None}
    if not a or not a.get("found") or a.get("fixed_m") is None:
        return row
    # one headline number isn't a split, unless it's from the club or its filing
    press = a.get("source_kind") not in ("filing", "club")
    if press and not a.get("split_given"):
        return row
    # and from the press, a "split" has to actually name some add-ons
    if press and not (a.get("addons_m") or 0) > 0:
        return row
    rate = TO_EUR.get((a.get("currency") or "EUR").upper(), 1.0) * 1e6
    fixed = float(a["fixed_m"]) * rate
    addons = float(a["addons_m"]) * rate if a.get("addons_m") else None
    if not 0.1e6 <= fixed <= 300e6 or (addons and addons > fixed * 1.5):
        return row
    head = deal.get("headline_eur")
    # the split has to fit the fee we know about, or it's probably another deal or a bid
    if head and not (fixed <= head * 1.25 and fixed + (addons or 0) >= head * 0.7):
        return row
    years = a.get("instalment_years")
    years = float(years) if years and 1 <= float(years) <= 8 else None
    sell_on = a.get("sell_on_pct")
    sell_on = float(sell_on) if sell_on and 0 < float(sell_on) <= 60 else None
    ev = [i for i in (a.get("evidence") or []) if 0 <= i < len(items)]
    kind = a.get("source_kind") or "news"
    row.update(found=True, fixed_eur=round(fixed, -4), addons_eur=addons and round(addons, -4),
               addons_kind=a.get("addons_kind") or "unknown", instalment_years=years,
               sell_on_pct=sell_on, effective_eur=round(effective(fixed, addons, years), -4),
               source_kind=kind, source_rank=RANK[kind], source_name=a.get("source_name"),
               url=items[ev[0]]["url"] if ev else None)
    return row


# ---------------------------------------------------------------- deals and saving

def pending(cur, n: int) -> list[dict]:
    """Recent moves first, then the story's fees, biggest first, skipping deals already
    found (or tried lately)."""
    cutoff = datetime.now(UTC) - timedelta(days=RETRY_DAYS)
    cur.execute("""
        select 'm:' || cm.mercato_id || ':' || cm.detected_on, null::int, cm.mercato_id, p.name,
               fc.name, tc.name, cm.detected_on, null::numeric
        from club_moves cm join players p using (mercato_id)
        left join clubs fc on fc.id = cm.from_club_id left join clubs tc on tc.id = cm.to_club_id
        where cm.to_club_id is not null
        union all
        select 'tm:' || f.tm_player_id || ':' || f.transfer_date, f.tm_player_id, m.mercato_id, h.name,
               f.from_club_name, f.to_club_name, f.transfer_date, f.fee_eur
        from fee_history f
        join value_history h on h.as_of = f.as_of and h.tm_player_id = f.tm_player_id
        left join id_map m on m.tm_player_id = f.tm_player_id
        where f.fee_eur >= 5e6""")
    deals = [dict(zip(("key", "tm_id", "mercato_id", "name", "from_club", "to_club", "date",
                       "headline_eur"), r)) for r in cur.fetchall()]
    cur.execute("select deal_key, found, checked_at from deal_terms")
    done = {k: (f, c) for k, f, c in cur.fetchall()}
    todo = [d for d in deals if d["key"] not in done or (not done[d["key"]][0] and done[d["key"]][1] < cutoff)]
    for d in todo:
        d["headline_eur"] = float(d["headline_eur"]) if d["headline_eur"] is not None else None
    todo.sort(key=lambda d: (d["key"].startswith("tm:"), -(d["headline_eur"] or 0)))
    return todo[:n]


COLS = ("deal_key", "tm_player_id", "mercato_id", "player_name", "to_club_name", "deal_date",
        "headline_eur", "found", "fixed_eur", "addons_eur", "addons_kind", "instalment_years",
        "sell_on_pct", "effective_eur", "source_kind", "source_rank", "source_name", "url")


def save(cur, row: dict) -> None:
    """Insert, or replace what we had unless it came from a more trusted source."""
    cur.execute(f"""
        insert into deal_terms ({", ".join(COLS)}, checked_at)
        values ({", ".join(["%s"] * len(COLS))}, now())
        on conflict (deal_key) do update set
            {", ".join(f"{c} = excluded.{c}" for c in COLS[1:])}, checked_at = now()
        where not deal_terms.found
           or (excluded.found and excluded.source_rank <= deal_terms.source_rank)""",
                [row[c] for c in COLS])


def show(deal: dict, items: list[dict], answer: dict | None) -> None:
    """What a deal's lookup read and what the AI made of it, for checking the hit rate."""
    print(f"  searches: {queries(deal)}")
    for i, it in enumerate(items):
        print(f"  [{i}] ({it['outlet']}) {it['title'][:140]}")
        if it.get("summary"):
            print(f"       summary: {it['summary'][:200]}")
        if it.get("detail"):
            print(f"       article: {it['detail'][:400]}")
    print(f"  AI: {answer}", flush=True)


def run(n: int = PER_RUN, dry: bool = False, debug: bool = False) -> dict:
    from mercato.db import connect

    if not settings.gemini_api_key:
        sys.exit("GEMINI_API_KEY is not set")
    stats = {"looked_up": 0, "found": 0, "by_source": {}}
    headers = {"User-Agent": "Mozilla/5.0 (compatible; MercatoBot/1.0; +https://mercato.kanishka-sarkar.com)"}
    with connect() as conn, conn.cursor() as cur, httpx.Client(headers=headers) as client:
        gemini = Gemini(settings.gemini_api_key, client)
        failures = 0
        for deal in pending(cur, n):
            t0 = time.monotonic()
            items = gather(client, deal)
            try:
                answer = ask(gemini, deal, items) if items else None
                failures = 0
            except httpx.HTTPError as e:
                # the AI is down or over quota: skip this deal (it's tried again next run),
                # and stop after a few in a row rather than burn the run
                failures += 1
                print(f"{deal['name']}: AI request failed ({e}), skipping", flush=True)
                if failures >= 3:
                    print("three AI failures in a row, stopping for now")
                    break
                continue
            if debug:
                show(deal, items, answer)
            row = to_row(deal, answer, items)
            stats["looked_up"] += 1
            if row["found"]:
                stats["found"] += 1
                stats["by_source"][row["source_kind"]] = stats["by_source"].get(row["source_kind"], 0) + 1
            print(f"{deal['name']} -> {deal.get('to_club')}: " + (
                f"€{row['fixed_eur'] / 1e6:.1f}m fixed" + (f" + €{row['addons_eur'] / 1e6:.1f}m add-ons" if row["addons_eur"] else "")
                + (f", {row['instalment_years']:.0f} yrs" if row["instalment_years"] else "")
                + (f", {row['sell_on_pct']:.0f}% sell-on" if row["sell_on_pct"] else "")
                + f" ({row['source_kind']}: {row['source_name']})" if row["found"] else
                f"nothing ({len(items)} results)") + f"  [{time.monotonic() - t0:.0f}s]", flush=True)
            if not dry:
                save(cur, row)
                conn.commit()
            if items:
                time.sleep(PAUSE_S)
    print(stats)
    return stats


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("-n", type=int, default=PER_RUN, help="deals to look up")
    ap.add_argument("--dry", action="store_true", help="print, save nothing")
    ap.add_argument("--debug", action="store_true", help="print what was read and the AI's answer")
    a = ap.parse_args()
    run(a.n, a.dry, a.debug)


if __name__ == "__main__":
    main()
