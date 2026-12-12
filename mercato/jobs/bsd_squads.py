"""Keep the top five clubs' squads current from Bzzoiro Sports Data (BSD).

Replaces jobs/squads.py (API-Football, account suspended). Each run:
  1. finds the five leagues and this season's teams, and links them to our clubs
     (clubs.bsd_team_id; db/overrides/bsd_clubs.csv with tm_id,bsd_team_id always wins)
  2. pulls every linked club's squad (1 request a club, ~100 in all)
  3. links BSD players to ours by date of birth and name (id_map.bsd_player_id)
  4. moves players to the club that lists them, marks those no longer listed anywhere as
     out of the top five, and records availability (injured, suspended) and last match

Unlinked players go to data/review/bsd_squads_unmatched.csv.

    uv run python -m mercato.jobs.bsd_squads
"""

import csv
import datetime as dt
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path

from mercato.config import CURRENT_SEASON
from mercato.mapping.match import assign
from mercato.mapping.names import club_similarity, player_key, player_similarity
from mercato.sources.bsd import Bsd, league_seasons, top5_leagues

REVIEW_DIR = Path("data/review")
OVERRIDES = Path("db/overrides/bsd_clubs.csv")
SAME_CLUB = 75.0   # date of birth agrees and he's at the club we have him at
ELSEWHERE = 85.0   # date of birth agrees, different club (a transfer)
NO_DOB = 92.0      # no date of birth on one side: same club and a near-exact name only
MARGIN = 5.0


def date(s) -> dt.date | None:
    if not s:
        return None
    try:
        return dt.date.fromisoformat(str(s)[:10])
    except ValueError:
        return None


@dataclass
class Plan:
    moves: list[tuple[int, int]] = field(default_factory=list)       # (club_id, mercato_id)
    new_ids: list[tuple[int, int]] = field(default_factory=list)     # (bsd_player_id, mercato_id)
    left: list[int] = field(default_factory=list)                    # mercato_ids
    status: list[tuple[int, dict]] = field(default_factory=list)     # (mercato_id, bsd player)
    unmatched: list[tuple[int, dict]] = field(default_factory=list)  # (club_id, bsd player)


def best_match(b: dict, club_id: int, by_dob: dict, by_club: dict, taken: set[int]) -> int | None:
    """Our mercato_id for one BSD squad player, or None when it isn't clear."""
    dob = date(b.get("date_of_birth"))
    if dob:
        cands = [c for c in by_dob.get(dob, []) if c["mercato_id"] not in taken]
        bar = lambda c: SAME_CLUB if c["club_id"] == club_id else ELSEWHERE
    else:
        cands = [c for c in by_club.get(club_id, []) if c["mercato_id"] not in taken]
        bar = lambda c: NO_DOB
    scored = sorted(((player_similarity(b["name"], c["name"]), c) for c in cands),
                    key=lambda x: -x[0])
    if not scored or scored[0][0] < bar(scored[0][1]):
        return None
    if len(scored) > 1 and scored[0][0] - scored[1][0] < MARGIN:
        return None
    return scored[0][1]["mercato_id"]


def plan(squads: dict[int, list[dict]], bsd_to_mid: dict[int, int],
         current_by_club: dict[int, set[int]], pool: list[dict]) -> Plan:
    """squads: club_id -> BSD squad rows. pool: our players with no BSD id yet
    (mercato_id, name, birth_date, club_id)."""
    out = Plan()
    by_dob, by_club = defaultdict(list), defaultdict(list)
    for p in pool:
        if p.get("birth_date"):
            by_dob[p["birth_date"]].append(p)
        if p.get("club_id"):
            by_club[p["club_id"]].append(p)
    taken = set(bsd_to_mid.values())
    listed: set[int] = set()
    for club_id, squad in squads.items():
        for b in squad:
            mid = bsd_to_mid.get(b["id"])
            if mid is None:
                mid = best_match(b, club_id, by_dob, by_club, taken)
                if mid is None:
                    out.unmatched.append((club_id, b))
                    continue
                taken.add(mid)
                out.new_ids.append((b["id"], mid))
            if mid in listed:
                continue  # in two squads mid-transfer: first one wins
            listed.add(mid)
            out.moves.append((club_id, mid))
            out.status.append((mid, b))
    for club_id in squads:
        out.left += sorted(current_by_club.get(club_id, set()) - listed)
    out.left = sorted(set(out.left) - listed)
    return out


def read_overrides() -> dict[int, int]:
    if not OVERRIDES.exists():
        return {}
    with OVERRIDES.open() as fh:
        return {int(r["tm_id"]): int(r["bsd_team_id"]) for r in csv.DictReader(fh)
                if r.get("tm_id") and r.get("bsd_team_id")}


def link_clubs(conn, api: Bsd, season: int = CURRENT_SEASON) -> dict:
    """clubs.bsd_team_id for every current top five club."""
    leagues = top5_leagues(list(api.pages("leagues/", include_inactive="true")))
    with conn.cursor() as cur:
        cur.execute("select id, tm_club_id, name, tm_competition from clubs where current_top5")
        ours = [dict(zip(["id", "tm_id", "name", "league"], r)) for r in cur.fetchall()]
    overrides = read_overrides()
    final, review = {}, []
    for code, league_id in leagues.items():
        season_id = league_seasons(api, league_id).get(season)
        teams = [{"id": t["id"], "name": t["name"]}
                 for t in api.pages("teams/", league_id=league_id, season_id=season_id)]
        for m in assign([c for c in ours if c["league"] == code], teams,
                        lambda a, b: club_similarity(a["name"], b["name"])):
            if m.left["tm_id"] in overrides:
                final[m.left["id"]] = overrides[m.left["tm_id"]]
            elif m.status == "auto":
                final[m.left["id"]] = m.right["id"]
            else:
                review.append((m.left["name"], m.right and m.right["name"], round(m.score)))
    with conn.cursor() as cur:
        cur.execute("update clubs set bsd_team_id = null where bsd_team_id is not null")
        cur.executemany("update clubs set bsd_team_id = %s where id = %s",
                        [(b, c) for c, b in final.items()])
    conn.commit()
    return {"leagues": leagues, "clubs_linked": len(final), "clubs_review": review}


def run(conn, api: Bsd) -> dict:
    today = dt.date.today()
    clubs_result = link_clubs(conn, api)
    with conn.cursor() as cur:
        cur.execute("select id, bsd_team_id, name from clubs where bsd_team_id is not null")
        clubs = cur.fetchall()
        cur.execute("select bsd_player_id, mercato_id from id_map where bsd_player_id is not null")
        bsd_to_mid = dict(cur.fetchall())
        cur.execute("select club_id, mercato_id from players where current_top5 and club_id is not null")
        current_by_club: dict[int, set[int]] = defaultdict(set)
        for c, m in cur.fetchall():
            current_by_club[c].add(m)
        cur.execute("""select p.mercato_id, p.name, p.birth_date, p.club_id from players p
                       left join id_map i using (mercato_id) where i.bsd_player_id is null""")
        pool = [dict(zip(["mercato_id", "name", "birth_date", "club_id"], r)) for r in cur.fetchall()]

    squads, names = {}, {}
    for club_id, team_id, name in clubs:
        body = api.get(f"teams/{team_id}/squad/")
        rows = body.get("results") or body.get("squad") or body.get("players") or []
        if rows:  # an empty squad is a hiccup, not a club with no players
            squads[club_id], names[club_id] = rows, name

    p = plan(squads, bsd_to_mid, current_by_club, pool)
    with conn.cursor() as cur:
        cur.executemany("""insert into id_map (mercato_id, bsd_player_id) values (%s, %s)
                           on conflict (mercato_id) do update set bsd_player_id = excluded.bsd_player_id""",
                        [(m, b) for b, m in p.new_ids])
        cur.executemany("""update players set club_id = %s, current_top5 = true, club_as_of = %s,
                           club_source = 'bsd' where mercato_id = %s""",
                        [(c, today, m) for c, m in p.moves])
        cur.executemany("""update players set current_top5 = false, club_as_of = %s, club_source = 'bsd'
                           where mercato_id = %s""", [(today, m) for m in p.left])
        cur.executemany("""update players set availability = %s, injury_type = %s, injury_return = %s,
                           last_played_at = %s where mercato_id = %s""",
                        [(b.get("availability") or None, b.get("injury_type") or None,
                          date(b.get("injury_expected_return")), b.get("last_played_at"), m)
                         for m, b in p.status])
        cur.execute("update clubs set squad_as_of = %s where id = any(%s)", (today, list(squads)))
    conn.commit()

    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    review = REVIEW_DIR / "bsd_squads_unmatched.csv"
    with review.open("w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["club", "bsd_player_id", "name", "date_of_birth", "position"])
        for c, b in sorted(p.unmatched, key=lambda x: (names.get(x[0]) or "", player_key(x[1]["name"]))):
            w.writerow([names.get(c), b["id"], b["name"], b.get("date_of_birth"), b.get("position")])
    return {**clubs_result, "squads": len(squads), "moved_or_confirmed": len(p.moves),
            "new_ids": len(p.new_ids), "left_top5": len(p.left), "unmatched": len(p.unmatched),
            "requests": api.requests_made, "review_file": str(review)}


if __name__ == "__main__":
    from mercato.db import connect, job_run

    api = Bsd(budget=400)
    with connect() as conn, job_run(conn, "bsd_squads") as stats:
        result = run(conn, api)
        stats["requests"] = api.requests_made
        stats["rows_written"] = result["moved_or_confirmed"]
    print(result)
