"""Match logs and shots for the top five from Bzzoiro Sports Data (BSD).

For every finished league match not pulled yet: per-player stats (minutes, rating, goals,
xG, xA, xGOT and the tackles, carries and saves the model uses) and every shot with position and xG.
Two requests a match, so a full season of the five leagues is ~3,500 and today's
matches are a handful. Players link through id_map.bsd_player_id (jobs/bsd_squads.py).

    uv run python -m mercato.jobs.bsd_matches                     # this season, new matches
    uv run python -m mercato.jobs.bsd_matches --seasons 2024 2025  # backfill
    uv run python -m mercato.jobs.bsd_matches --seasons 2018 --no-shots  # player stats only

Past seasons are pulled player stats first (what the model needs, 1 request a match) and
their shots later, by backfill_shots, once everything essential is in (jobs/bsd_daily.py).
"""

import argparse

from mercato.config import CURRENT_SEASON
from mercato.sources.bsd import Bsd, BudgetExceeded, league_seasons, top5_leagues

NO_SHOT_RUN = 15  # this many matches in a row without a shot feed: the season has none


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


def side_xg(stats: dict, side: str) -> float | None:
    return num((((stats.get("stats") or {}).get(side) or {}).get("xg") or {}).get("actual"))


def event_row(e: dict, league: str, season: int, clubs: dict[int, int], stats: dict) -> dict:
    return {"bsd_event_id": e["id"], "league": league, "season": season, "kickoff": e["event_date"],
            "home_bsd_id": e.get("home_team_id"), "away_bsd_id": e.get("away_team_id"),
            "home_club_id": clubs.get(e.get("home_team_id")), "away_club_id": clubs.get(e.get("away_team_id")),
            "home_goals": e.get("home_score"), "away_goals": e.get("away_score"),
            "home_xg": side_xg(stats, "home"), "away_xg": side_xg(stats, "away"), "xg_estimated": stats.get("xg_estimated")}


# BSD's per-player stats beyond the basics, by the names BSD uses (they follow SofaScore's,
# in snake case); the first name present wins. BSD leaves a stat out when it is zero, so a
# missing name reads as 0 for a player who played, and coverage() shows if a name is wrong.
EXTRA = {
    "duels_won": ("duel_won",),
    "duels_lost": ("duel_lost",),
    "aerials_lost": ("aerial_lost",),
    "dribbled_past": ("challenge_lost", "dribbled_past"),
    "tackles": ("total_tackle", "tackles"),
    "passes": ("total_pass",),
    "passes_accurate": ("accurate_pass",),
    "long_balls": ("total_long_balls",),
    "long_balls_accurate": ("accurate_long_balls",),
    "crosses": ("total_cross",),
    "crosses_accurate": ("accurate_cross",),
    "errors_shot": ("error_lead_to_a_shot", "error_lead_to_shot"),
    "errors_goal": ("error_lead_to_a_goal", "error_lead_to_goal"),
    "blocks": ("outfielder_block", "blocked_shot"),
}
STATS_V = 2  # matches pulled with EXTRA


def extra(r: dict) -> dict:
    out = {}
    for col, keys in EXTRA.items():
        v = next((r[k] for k in keys if k in r), None)
        out[col] = whole(v) if v is not None else (0 if r.get("minutes_played") else None)
    return out


def coverage(rows: list[dict]) -> dict:
    """For each EXTRA column, the share of rows where BSD actually sent one of its names:
    a name that never turns up is probably wrong rather than always zero."""
    n = len(rows) or 1
    return {col: round(sum(any(k in r for k in keys) for r in rows) / n, 2)
            for col, keys in EXTRA.items()}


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
                    "key_passes": whole(r.get("key_pass")),
                    # only what the model and the site use (the whole payload filled the free
                    # database: migration 023)
                    "big_chances": whole(r.get("big_chance_created")),
                    "prog_carries": whole(r.get("progressive_ball_carries_count")),
                    "tackles_won": whole(r.get("won_tackle")),
                    "interceptions": whole(r.get("interception")),
                    "recoveries": whole(r.get("ball_recovery")),
                    "aerials_won": whole(r.get("aerial_won")),
                    "clearances": whole(r.get("total_clearance")),
                    "saves": whole(r.get("saves")), "touches": whole(r.get("touches")),
                    "goals_prevented": num(r.get("goals_prevented")), **extra(r)})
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


def run(conn, api: Bsd, seasons: list[int], leagues_wanted: list[str] | None = None,
        shots: bool = True) -> dict:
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
                for e in sorted(todo, key=lambda e: e["event_date"]):
                    ps = api.get(f"events/{e['id']}/player-stats/")
                    st = api.get(f"events/{e['id']}/stats/") if shots else {}
                    upsert(conn, "bsd_events", [{**event_row(e, code, season, clubs, st), "shots_pulled": shots,
                                                 "stats_v": STATS_V}],
                           ["bsd_event_id"],
                           update=["home_goals", "away_goals", "home_xg", "away_xg", "xg_estimated",
                                   "home_club_id", "away_club_id", "stats_v"])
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


def repull_stats(conn, api: Bsd, first_season: int, deadline: float | None = None,
                 batch: int = 25) -> dict:
    """Player stats again for matches pulled before EXTRA existed, newest first, back to
    first_season (one request a match), saved batch matches at a time. Stops at the request
    budget or at deadline (time.monotonic()), whichever comes first, so the run ends cleanly
    and prints what it did. Reports how often each new stat turned up, and the names BSD sent
    in the first row, so a wrong name is caught on the first day."""
    import time

    from mercato.db import upsert

    with conn.cursor() as cur:
        cur.execute("select bsd_team_id, id from clubs where bsd_team_id is not null")
        clubs = dict(cur.fetchall())
        cur.execute("select bsd_player_id, mercato_id from id_map where bsd_player_id is not null")
        players = dict(cur.fetchall())
        cur.execute("""select bsd_event_id from bsd_events where stats_v < %s and season >= %s
                       order by season desc, kickoff desc""", (STATS_V, first_season))
        todo = [r[0] for r in cur.fetchall()]
    pulled, seen, sample, stopped = 0, [], None, None
    rows: list[dict] = []
    done: list[int] = []

    def flush():
        nonlocal pulled
        if not done:
            return
        if rows:
            upsert(conn, "bsd_player_match", rows, ["bsd_event_id", "bsd_player_id"],
                   update=[c for c in rows[0] if c not in ("bsd_event_id", "bsd_player_id")])
        with conn.cursor() as cur:
            cur.execute("update bsd_events set stats_v = %s where bsd_event_id = any(%s)",
                        (STATS_V, done))
        conn.commit()
        pulled += len(done)
        rows.clear()
        done.clear()

    try:
        for eid in todo:
            if deadline is not None and time.monotonic() > deadline:
                stopped = "time"
                break
            raw = api.get(f"events/{eid}/player-stats/").get("player_stats") or []
            if raw and sample is None:
                sample = sorted(raw[0])
            if len(seen) < 2000:
                seen += [r for r in raw if r.get("minutes_played")]
            rows.extend(player_rows(eid, raw, players, clubs))
            done.append(eid)
            if len(done) >= batch:
                flush()
    except BudgetExceeded as e:
        stopped = str(e)
    flush()
    return {"matches": pulled, "left": len(todo) - pulled, "coverage": coverage(seen),
            "bsd_names": sample, "requests": api.requests_made, "stopped": stopped}


def backfill_shots(conn, api: Bsd) -> dict:
    """Shots for matches pulled without them, newest first. A league season whose first
    matches have no shot feed has none at all, so the rest of it is marked done unasked."""
    from mercato.db import upsert

    with conn.cursor() as cur:
        cur.execute("select bsd_player_id, mercato_id from id_map where bsd_player_id is not null")
        players = dict(cur.fetchall())
        cur.execute("""select bsd_event_id, league, season from bsd_events where not shots_pulled
                       order by season desc, league, kickoff""")
        todo = cur.fetchall()
    pulled, empty_run, dead, stopped = 0, {}, set(), None
    try:
        for eid, league, season in todo:
            key = (league, season)
            if key in dead:
                continue
            st = api.get(f"events/{eid}/stats/")
            shots = st.get("shotmap") or []
            empty_run[key] = 0 if shots else empty_run.get(key, 0) + 1
            sr = shot_rows(eid, shots, players)
            upsert(conn, "bsd_shots", sr, ["bsd_event_id", "idx"],
                   update=[c for c in (sr[0] if sr else {}) if c not in ("bsd_event_id", "idx")])
            with conn.cursor() as cur:
                cur.execute("""update bsd_events set shots_pulled = true, home_xg = coalesce(%s, home_xg),
                               away_xg = coalesce(%s, away_xg), xg_estimated = coalesce(%s, xg_estimated)
                               where bsd_event_id = %s""",
                            (side_xg(st, "home"), side_xg(st, "away"), st.get("xg_estimated"), eid))
                if empty_run[key] >= NO_SHOT_RUN:
                    dead.add(key)
                    cur.execute("update bsd_events set shots_pulled = true where league = %s and season = %s",
                                key)
            conn.commit()
            pulled += 1
    except BudgetExceeded as e:
        stopped = str(e)
    return {"shots_matches": pulled, "seasons_without_shots": sorted(dead), "requests": api.requests_made,
            "stopped": stopped}


if __name__ == "__main__":
    from mercato.db import connect, job_run

    ap = argparse.ArgumentParser()
    ap.add_argument("--seasons", type=int, nargs="+", default=[CURRENT_SEASON])
    ap.add_argument("--no-shots", action="store_true", help="player stats only (1 request a match)")
    ap.add_argument("--leagues", nargs="+", help="GB1 ES1 IT1 L1 FR1 (default all)")
    ap.add_argument("--budget", type=int, default=6000, help="most requests this run")
    args = ap.parse_args()
    api = Bsd(budget=args.budget)
    with connect() as conn, job_run(conn, "bsd_matches") as stats:
        result = run(conn, api, args.seasons, args.leagues, shots=not args.no_shots)
        stats["requests"] = api.requests_made
        stats["rows_written"] = result["rows_written"]
    print(result)
