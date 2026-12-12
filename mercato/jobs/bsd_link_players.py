"""Link BSD players we only know from match stats to our players.

Squads (jobs/bsd_squads.py) link today's top five players. Past seasons are full of players
who have since retired or left, who appear in bsd_player_match only as a BSD id. This looks
each one up (1 request a player, those with the most minutes first), links him by date of
birth and name, and fills in mercato_id on his matches and shots.

    uv run python -m mercato.jobs.bsd_link_players --budget 1500
"""

import argparse
from collections import defaultdict

from mercato.jobs.bsd_squads import best_match, date
from mercato.sources.bsd import Bsd, BudgetExceeded


def run(conn, api: Bsd, season: int | None = None) -> dict:
    """season: only players who played in that season (the daily job goes season by season)."""
    with conn.cursor() as cur:
        cur.execute("""select b.bsd_player_id, sum(coalesce(b.minutes, 0)) m from bsd_player_match b
                       join bsd_events e using (bsd_event_id)
                       where b.mercato_id is null and (%(s)s::int is null or e.season = %(s)s)
                       group by 1 order by m desc""", {"s": season})
        todo = [r[0] for r in cur.fetchall()]
        cur.execute("select bsd_player_id from bsd_unlinked")
        tried = {r[0] for r in cur.fetchall()}
        cur.execute("""select p.mercato_id, p.name, p.birth_date, p.club_id from players p
                       left join id_map i using (mercato_id) where i.bsd_player_id is null""")
        pool = [dict(zip(["mercato_id", "name", "birth_date", "club_id"], r)) for r in cur.fetchall()]
    by_dob = defaultdict(list)
    for p in pool:
        if p["birth_date"]:
            by_dob[p["birth_date"]].append(p)
    taken: set[int] = set()
    linked, missed, stopped = [], [], None
    try:
        for bid in todo:
            if bid in tried:
                continue
            body = api.get(f"players/{bid}/")
            if not body:
                missed.append((bid, None, None))
                continue
            b = {"id": bid, "name": body.get("name") or "", "date_of_birth": body.get("date_of_birth")}
            mid = best_match(b, -1, by_dob, {}, taken) if date(b["date_of_birth"]) else None
            if mid is None:
                missed.append((bid, b["name"], date(b["date_of_birth"])))
            else:
                taken.add(mid)
                linked.append((mid, bid))
    except BudgetExceeded as e:
        stopped = str(e)

    with conn.cursor() as cur:
        cur.executemany("""insert into id_map (mercato_id, bsd_player_id) values (%s, %s)
                           on conflict (mercato_id) do update set bsd_player_id = excluded.bsd_player_id""",
                        linked)
        # not in our data (or not clearly): remember, so tomorrow's run doesn't ask again
        cur.executemany("""insert into bsd_unlinked (bsd_player_id, name, birth_date) values (%s, %s, %s)
                           on conflict (bsd_player_id) do nothing""", missed)
        for t in ("bsd_player_match", "bsd_shots"):
            cur.execute(f"""update {t} b set mercato_id = i.mercato_id from id_map i
                            where b.mercato_id is null and i.bsd_player_id = b.bsd_player_id""")
    conn.commit()
    return {"looked_up": len(linked) + len(missed), "linked": len(linked), "not_ours": len(missed),
            "left": len([b for b in todo if b not in tried]) - len(linked) - len(missed),
            "requests": api.requests_made, "stopped": stopped}


if __name__ == "__main__":
    from mercato.db import connect, job_run

    ap = argparse.ArgumentParser()
    ap.add_argument("--budget", type=int, default=1500)
    args = ap.parse_args()
    api = Bsd(budget=args.budget)
    with connect() as conn, job_run(conn, "bsd_link_players") as stats:
        result = run(conn, api)
        stats["requests"] = api.requests_made
        stats["rows_written"] = result["linked"]
    print(result)
