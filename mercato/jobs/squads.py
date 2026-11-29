"""Keep clubs' squads current from API-Football's squad lists.

The Transfermarkt dataset stopped updating on 6 July 2026, so summer moves are missing
from it. This job pulls each top five club's current squad (1 request per club, any plan)
and moves players to the club that lists them. A player his old club no longer lists, and
no other fetched club does, leaves the top five (current_top5 false) until a squad lists
him again; a move to a club not fetched yet shows up when that club comes round.

Stalest clubs first, at most --max clubs per run, so a daily run cycles every club about
once a week inside the free plan's 100 requests.

    uv run python -m mercato.jobs.squads            # up to 90 clubs older than 6 days
    uv run python -m mercato.jobs.squads --max 5    # a small test run
"""

import argparse
import csv
import datetime as dt
from dataclasses import dataclass, field

from mercato.mapping.ids import (
    GLOBAL_AUTO,
    REVIEW_DIR,
    age_on,
    global_candidates,
    player_score,
)
from mercato.mapping.names import player_key
from mercato.sources.api_football import ApiFootball, BudgetExceeded

STALE_DAYS = 6


@dataclass
class Plan:
    moves: list[tuple[int, int]] = field(default_factory=list)     # (club_id, mercato_id)
    new_ids: list[tuple[int, int]] = field(default_factory=list)   # (api_id, mercato_id)
    left: list[int] = field(default_factory=list)                  # mercato_ids
    unmatched: list[tuple[int, dict]] = field(default_factory=list)  # (club_id, api player)


def plan(squads: dict[int, list[dict]], api_to_mid: dict[int, int],
         current_by_club: dict[int, set[int]], pool: list[dict]) -> Plan:
    """What the fetched squads change. squads: club_id -> API players (id, name, age,
    position). pool: players with no API id yet, as dicts for player_score (mercato_id,
    name, age, group), the only ones a new API id may be matched to."""
    out = Plan()
    listed: set[int] = set()
    keys = [player_key(p["name"]) for p in pool]
    taken: set[int] = set(api_to_mid.values())
    for club_id, squad in squads.items():
        for a in squad:
            mid = api_to_mid.get(a["id"])
            if mid is None:
                # someone new to our id map: a strict name, age and position match only
                scored = sorted(((player_score(c, a), c) for c in global_candidates(a, pool, keys)
                                 if c["mercato_id"] not in taken), key=lambda x: -x[0])
                clear = len(scored) == 1 or (len(scored) > 1 and scored[0][0] - scored[1][0] >= 5)
                if scored and scored[0][0] >= GLOBAL_AUTO and clear:
                    mid = scored[0][1]["mercato_id"]
                    taken.add(mid)
                    out.new_ids.append((a["id"], mid))
                else:
                    out.unmatched.append((club_id, a))
                    continue
            if mid in listed:
                continue  # listed by two clubs mid-transfer: first one wins
            listed.add(mid)
            out.moves.append((club_id, mid))
    for club_id in squads:
        out.left += sorted(current_by_club.get(club_id, set()) - listed)
    return out


def run(conn, api: ApiFootball, max_clubs: int = 90, stale_days: int = STALE_DAYS) -> dict:
    today = dt.date.today()
    with conn.cursor() as cur:
        cur.execute("""select id, api_football_id, name from clubs
                       where current_top5 and api_football_id is not null
                         and (squad_as_of is null or squad_as_of <= %s)
                       order by squad_as_of nulls first, id limit %s""",
                    (today - dt.timedelta(days=stale_days), max_clubs))
        clubs = cur.fetchall()
        cur.execute("select api_football_id, mercato_id from id_map where api_football_id is not null")
        api_to_mid = dict(cur.fetchall())
        cur.execute("select club_id, mercato_id from players where current_top5 and club_id is not null")
        current_by_club: dict[int, set[int]] = {}
        for c, m in cur.fetchall():
            current_by_club.setdefault(c, set()).add(m)
        cur.execute("""select p.mercato_id, p.name, p.birth_date, p.position_group
                       from players p join id_map i using (mercato_id)
                       where i.api_football_id is null""")
        pool = [{"mercato_id": m, "name": n, "age": age_on(b, today), "group": g}
                for m, n, b, g in cur.fetchall()]

    squads: dict[int, list[dict]] = {}
    names = {}
    for club_id, api_club, name in clubs:
        try:
            body = api.get("players/squads", team=api_club)
        except BudgetExceeded:
            break
        names[club_id] = name
        squads[club_id] = [
            {"id": x["id"], "name": x["name"], "age": x.get("age"), "position": x.get("position")}
            for x in (body["response"][0]["players"] if body["response"] else [])
        ]
    # an empty list is an API hiccup, not a club with no players: skip it
    squads = {c: s for c, s in squads.items() if s}

    p = plan(squads, api_to_mid, current_by_club, pool)
    with conn.cursor() as cur:
        cur.executemany("update id_map set api_football_id = %s, match_method = 'squad' "
                        "where mercato_id = %s", p.new_ids)
        cur.executemany("""update players set club_id = %s, current_top5 = true, club_as_of = %s,
                           club_source = 'api-football' where mercato_id = %s""",
                        [(c, today, m) for c, m in p.moves])
        cur.executemany("""update players set current_top5 = false, club_as_of = %s,
                           club_source = 'api-football' where mercato_id = %s""",
                        [(today, m) for m in p.left])
        cur.execute("update clubs set squad_as_of = %s where id = any(%s)", (today, list(squads)))
    conn.commit()

    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    review = REVIEW_DIR / "squads_unmatched.csv"
    with review.open("w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["club", "api_football_id", "api_name", "age", "position"])
        for c, a in p.unmatched:
            w.writerow([names.get(c), a["id"], a["name"], a.get("age"), a.get("position")])
    return {"clubs": len(squads), "clubs_due": len(clubs), "moved_or_confirmed": len(p.moves),
            "new_ids": len(p.new_ids), "left_top5": len(p.left), "unmatched": len(p.unmatched),
            "requests": api.requests_made, "review_file": str(review)}


if __name__ == "__main__":
    from mercato.db import connect, job_run

    ap = argparse.ArgumentParser()
    ap.add_argument("--max", type=int, default=90, help="most clubs to fetch this run")
    ap.add_argument("--stale-days", type=int, default=STALE_DAYS)
    args = ap.parse_args()
    api = ApiFootball(budget=args.max)
    with connect() as conn, job_run(conn, "squads") as stats:
        result = run(conn, api, args.max, args.stale_days)
        stats["requests"] = api.requests_made
    print(result)
