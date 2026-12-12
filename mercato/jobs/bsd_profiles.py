"""BSD player profiles for today's top five players: expert rating, attributes, contract and
wage. One request a player; each is refreshed once a week, the stalest first.

    uv run python -m mercato.jobs.bsd_profiles --budget 500
"""

import argparse
import datetime as dt

from psycopg.types.json import Jsonb

from mercato.jobs.bsd_squads import date
from mercato.sources.bsd import Bsd, BudgetExceeded

STALE_DAYS = 7


def num(v):
    try:
        return None if v is None else float(v)
    except (TypeError, ValueError):
        return None


def profile_row(bid: int, mid: int | None, b: dict) -> dict:
    wage = num(b.get("wage_eur_annual"))
    return {"bsd_player_id": bid, "mercato_id": mid, "rating": num(b.get("rating")),
            "potential": b.get("potential") or None, "injury_risk": b.get("injury_risk") or None,
            "attributes": Jsonb(b.get("attributes")) if b.get("attributes") else None,
            "attributes_history": Jsonb(b.get("attributes_history")) if b.get("attributes_history") else None,
            "strengths": Jsonb(b.get("strengths") or []), "weaknesses": Jsonb(b.get("weaknesses") or []),
            "contract_until": date(b.get("contract_until")),
            "wage_eur_annual": int(wage) if wage else None,
            "height_cm": int(b["height_cm"]) if b.get("height_cm") else None,
            "preferred_foot": b.get("preferred_foot") or None,
            "fetched_at": dt.datetime.now(dt.UTC)}


def run(conn, api: Bsd, stale_days: int = STALE_DAYS, limit: int | None = None) -> dict:
    """limit: most profiles this run, so the first fill doesn't crowd out the backfill."""
    from mercato.db import upsert

    with conn.cursor() as cur:
        cur.execute("""select i.bsd_player_id, i.mercato_id from players p
                       join id_map i using (mercato_id)
                       left join bsd_player_profile f on f.bsd_player_id = i.bsd_player_id
                       where p.current_top5 and i.bsd_player_id is not null
                         and (f.fetched_at is null or f.fetched_at < now() - %s * interval '1 day')
                       order by f.fetched_at nulls first""", (stale_days,))
        todo = cur.fetchall()[:limit]
    done, stopped = 0, None
    try:
        for bid, mid in todo:
            body = api.get(f"players/{bid}/")
            if not body:
                continue
            row = profile_row(bid, mid, body)
            upsert(conn, "bsd_player_profile", [row], ["bsd_player_id"],
                   update=[c for c in row if c != "bsd_player_id"])
            conn.commit()
            done += 1
    except BudgetExceeded as e:
        stopped = str(e)
    return {"profiles": done, "due": len(todo), "stopped": stopped}


if __name__ == "__main__":
    from mercato.db import connect, job_run

    ap = argparse.ArgumentParser()
    ap.add_argument("--budget", type=int, default=500)
    args = ap.parse_args()
    api = Bsd(budget=args.budget)
    with connect() as conn, job_run(conn, "bsd_profiles") as stats:
        result = run(conn, api)
        stats["requests"] = api.requests_made
        stats["rows_written"] = result["profiles"]
    print(result)
