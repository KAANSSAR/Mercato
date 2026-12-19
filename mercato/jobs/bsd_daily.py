"""The daily BSD run: one request budget, spent in order of what matters most.

  1. squads: moves, promotions, injuries (~110 requests)
  2. this season's new matches, with shots
  2b. player profiles (expert rating, contract), up to 600 a day, each refreshed weekly
  3. past seasons, newest first, one season at a time: player stats (what the valuation
     model learns from), then linking that season's players to ours, so each season lands
     complete before the next one starts
  4. the last five seasons' player stats again, for the duel, passing and error numbers
     defenders are judged on (model v3.1); a match pulled since already has them
  5. once every season back to 2014/15 is in: past seasons' shots, for the shot maps

Whatever doesn't fit today carries on tomorrow; done work is never asked for again.

    uv run python -m mercato.jobs.bsd_daily
"""

import argparse

from mercato.config import CURRENT_SEASON
from mercato.jobs import bsd_link_players, bsd_matches, bsd_profiles, bsd_squads
from mercato.sources.bsd import Bsd, BudgetExceeded

FIRST_SEASON = 2014
REPULL_SEASONS = 5  # the rating's three-year window, plus two for the backtest
# GitHub stops the job at the workflow's timeout without letting it print what it did: stop
# the slow parts a little before (workflow: 300 minutes)
TIME_LIMIT_MIN = 280
PROFILES_PER_DAY = 600  # all ~2,400 in four days, then each refreshed weekly


def run(conn, api: Bsd, first: int = FIRST_SEASON) -> dict:
    import time

    deadline = time.monotonic() + TIME_LIMIT_MIN * 60
    out: dict = {}
    try:
        sq = bsd_squads.run(conn, api)
        out["squads"] = {k: sq[k] for k in ("squads", "new_ids", "left_top5", "unmatched")}
        out["this_season"] = bsd_matches.run(conn, api, [CURRENT_SEASON])
        if out["this_season"]["stopped"]:
            return out
        out["profiles"] = bsd_profiles.run(conn, api, limit=PROFILES_PER_DAY)
        if out["profiles"]["stopped"]:
            return out
        for season in range(CURRENT_SEASON - 1, first - 1, -1):
            m = bsd_matches.run(conn, api, [season], shots=False)
            link = bsd_link_players.run(conn, api, season=season)
            if m["matches_pulled"] or link["looked_up"]:
                out[str(season)] = {"matches": m["matches_pulled"], "players_linked": link["linked"],
                                    "players_not_ours": link["not_ours"]}
            if m["stopped"] or link["stopped"]:
                out["stopped_in"] = season
                return out
        out["repull"] = bsd_matches.repull_stats(conn, api, CURRENT_SEASON - REPULL_SEASONS,
                                                 deadline=deadline)
        if out["repull"]["stopped"]:
            return out
        out["past_shots"] = bsd_matches.backfill_shots(conn, api)
    except BudgetExceeded:
        out["stopped"] = "budget"
    return out


if __name__ == "__main__":
    from mercato.db import connect, job_run

    ap = argparse.ArgumentParser()
    ap.add_argument("--budget", type=int, default=7200, help="requests today (free plan: 7,500)")
    args = ap.parse_args()
    api = Bsd(budget=args.budget)
    with connect() as conn, job_run(conn, "bsd_daily") as stats:
        result = run(conn, api)
        stats["requests"] = api.requests_made
    result["requests"] = api.requests_made
    print(result, flush=True)
