"""Match logs and shots for the top five from Bzzoiro Sports Data (BSD).

For every finished league match not pulled yet: per-player stats (minutes, rating, goals,
xG, xA, xGOT and ~70 more, kept whole in jsonb) and every shot with position and xG.
Two requests a match, so a full season of the five leagues is ~3,500 and today's
matches are a handful. Players link through id_map.bsd_player_id (jobs/bsd_squads.py).

    uv run python -m mercato.jobs.bsd_matches                     # this season, new matches
    uv run python -m mercato.jobs.bsd_matches --seasons 2024 2025  # backfill
    uv run python -m mercato.jobs.bsd_matches --backfill           # every past season, newest first

Older seasons carry player stats but no shot feed, so once the first matches of a season
come back without shots, the rest of that season skips the shots request (half the cost).
"""

import argparse

from psycopg.types.json import Jsonb

from mercato.config import CURRENT_SEASON
from mercato.sources.bsd import Bsd, BudgetExceeded, league_seasons, top5_leagues

NO_SHOT_RUN = 15  # this many matches without a shot feed and the season has none
FIRST_BACKFILL = 2014


def num(v):
    try:
        return None if v is None else float(v)
    except (TypeError, ValueError):
        return None


def whole(v):
    f = num(v)
    return None if f is None else round(f)


def point(v) -> tuple[float | None, float | None]:
    if isinstance(v, dict):
        return num(v.get("x")), num(v.get("y"))
    if isinstance(v, list | tuple) and len(v) >= 2:
        return num(v[0]), num(v[1])
    return None, None


def event_row(e: dict, league: str, season: int, clubs: dict[int, int], stats: dict) -> dict:
    side = (stats.get("stats") or {})
    xg = lambda s: num(((side.get(s) or {}).get("xg") or {}).get("actual"))
    return {"bsd_event_id": e["id"], "league": league, "season": season, "kickoff": e["event_date"],
            "home_bsd_id": e.get("home_team_id"), "away_bsd_id": e.get("away_team_id"),
            "home_club_id": clubs.get(e.get("home_team_id")), "away_club_id": clubs.get(e.get("away_team_id")),
            "home_goals": e.get("home_score"), "away_goals": e.get("away_score"),
            "home_xg": xg("home"), "away_xg": xg("away"), "xg_estimated": stats.get("xg_estimated")}


def player_rows(event_id: int, rows: list[dict], players: dict[int, int], clubs: dict[int, int]) -> list[dict]:
    out = []
    for r in rows:
        pid = r.get("player_id")
        if pid is None:
            continue
        out.append({"bsd_event_id": event_id, "bsd_player_id": pid, "mercato_id": players.get(pid),
                    "bsd_team_id": r.get("team_id"), "club_id": clubs.get(r.get("team_id")),
                    "minutes": whole(r.get("minutes_played")), "rating": num(r.get("rating")),
                    "goals": whole(r.get("goals")), "assists": whole(r.get("goal_assist")),
                    "xg": num(r.get("expected_goals")), "xa": num(r.get("expected_assists")),
                    "xgot": num(r.get("expected_goals_on_target")), "shots": whole(r.get("total_shots")),
                    "key_passes": whole(r.get("key_pass")), "stats": Jsonb(r)})
    return out


def shot_rows(event_id: int, shots: list[dict], players: dict[int, int]) -> list[dict]:
    out = []
    for i, s in enumerate(shots):
        x, y = point(s.get("pos"))
        gx, gy = point(s.get("gm"))
        pid = s.get("player_id")
        out.append({"bsd_event_id": event_id, "idx": i, "bsd_player_id": pid, "mercato_id": players.get(pid),
                    "home": s.get("home"), "minute": whole(s.get("min")), "added": whole(s.get("added")),
                    "result": s.get("type"), "situation": s.get("sit"), "body": s.get("body"),
                    "x": x, "y": y, "goal_x": gx, "goal_y": gy, "xg": num(s.get("xg")),
                    "xgot": num(s.get("xgot")), "xg_estimated": s.get("xg_estimated")})
    return out


def run(conn, api: Bsd, seasons: list[int], leagues_wanted: list[str] | None = None) -> dict:
    from mercato.db import upsert

    with conn.cursor() as cur:
        cur.execute("select bsd_team_id, id from clubs where bsd_team_id is not null")
        clubs = dict(cur.fetchall())
        cur.execute("select bsd_player_id, mercato_id from id_map where bsd_player_id is not null")
        players = dict(cur.fetchall())
        cur.execute("select bsd_event_id from bsd_events")
        done = {r[0] for r in cur.fetchall()}

    leagues = top5_leagues(list(api.pages("leagues/", include_inactive="true")))
    pulled, rows_written, stopped = 0, 0, None
    leagues = {c: lid for c, lid in leagues.items() if not leagues_wanted or c in leagues_wanted}
    try:
        season_ids = {code: league_seasons(api, lid) for code, lid in leagues.items()}
        for season in seasons:  # newest first across the five, so a stopped backfill is even
            for code, league_id in leagues.items():
                season_id = season_ids[code].get(season)
                if season_id is None:
                    continue
                todo = [e for e in api.pages("events/", league_id=league_id, season_id=season_id,
                                             status="finished") if e["id"] not in done]
                no_shots = 0  # matches in a row with no shot feed
                for e in sorted(todo, key=lambda e: e["event_date"]):
                    ps = api.get(f"events/{e['id']}/player-stats/")
                    st = api.get(f"events/{e['id']}/stats/") if no_shots < NO_SHOT_RUN else {}
                    no_shots = no_shots + 1 if not st.get("shotmap") else 0
                    upsert(conn, "bsd_events", [event_row(e, code, season, clubs, st)], ["bsd_event_id"],
                           update=["home_goals", "away_goals", "home_xg", "away_xg", "xg_estimated",
                                   "home_club_id", "away_club_id"])
                    pr = player_rows(e["id"], ps.get("player_stats") or [], players, clubs)
                    sr = shot_rows(e["id"], st.get("shotmap") or [], players)
                    rows_written += upsert(conn, "bsd_player_match", pr, ["bsd_event_id", "bsd_player_id"],
                                           update=[c for c in (pr[0] if pr else {}) if c not in
                                                   ("bsd_event_id", "bsd_player_id")])
                    rows_written += upsert(conn, "bsd_shots", sr, ["bsd_event_id", "idx"],
                                           update=[c for c in (sr[0] if sr else {}) if c not in
                                                   ("bsd_event_id", "idx")])
                    conn.commit()  # each match lands on its own, so a stopped run resumes
                    pulled += 1
    except BudgetExceeded as e:
        stopped = str(e)

    # players linked since their matches were pulled
    with conn.cursor() as cur:
        for t in ("bsd_player_match", "bsd_shots"):
            cur.execute(f"""update {t} b set mercato_id = i.mercato_id from id_map i
                            where b.mercato_id is null and i.bsd_player_id = b.bsd_player_id""")
    conn.commit()
    return {"matches_pulled": pulled, "rows_written": rows_written, "requests": api.requests_made,
            "stopped": stopped}


if __name__ == "__main__":
    from mercato.db import connect, job_run

    ap = argparse.ArgumentParser()
    ap.add_argument("--seasons", type=int, nargs="+", default=[CURRENT_SEASON])
    ap.add_argument("--backfill", action="store_true",
                    help=f"this season, then every past one back to {FIRST_BACKFILL}, newest first")
    ap.add_argument("--leagues", nargs="+", help="GB1 ES1 IT1 L1 FR1 (default all)")
    ap.add_argument("--budget", type=int, default=6000, help="most requests this run")
    args = ap.parse_args()
    api = Bsd(budget=args.budget)
    with connect() as conn, job_run(conn, "bsd_matches") as stats:
        seasons = list(range(CURRENT_SEASON, FIRST_BACKFILL - 1, -1)) if args.backfill else args.seasons
        result = run(conn, api, seasons, args.leagues)
        stats["requests"] = api.requests_made
        stats["rows_written"] = result["rows_written"]
    print(result)
