"""Which stat names BSD actually sends in a match's player stats, and how often each is
non-zero. For checking a column that comes out zero for everyone (progressive carries).
Two requests; prints names and counts only, never the token.

    uv run python -m mercato.jobs.bsd_keys            # names with carr / prog / dribbl in them
    uv run python -m mercato.jobs.bsd_keys --all      # every name
"""

import argparse
import re
from collections import Counter

from mercato.sources.bsd import Bsd


def main() -> None:
    from mercato.db import connect

    ap = argparse.ArgumentParser()
    ap.add_argument("--all", action="store_true")
    args = ap.parse_args()
    with connect() as conn, conn.cursor() as cur:
        cur.execute("""select e.bsd_event_id from bsd_events e
                       where exists (select 1 from bsd_player_match m where m.bsd_event_id = e.bsd_event_id)
                       order by e.bsd_event_id desc limit 2""")
        events = [r[0] for r in cur.fetchall()]
    api = Bsd(budget=5)
    seen, nonzero, rows = Counter(), Counter(), 0
    for eid in events:
        for r in api.get(f"events/{eid}/player-stats/").get("player_stats") or []:
            rows += 1
            for k, v in r.items():
                seen[k] += 1
                if isinstance(v, int | float) and v:
                    nonzero[k] += 1
    pick = re.compile(r"carr|prog|dribbl|run", re.IGNORECASE)
    print(f"events {events}, player rows {rows}")
    for k in sorted(seen):
        if args.all or pick.search(k):
            print(f"  {k:<45} sent {seen[k]:>3}  non-zero {nonzero[k]:>3}")


if __name__ == "__main__":
    main()
