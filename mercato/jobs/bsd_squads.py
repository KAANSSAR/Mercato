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


@dataclass
class LeaguePlan:
    links: dict[int, int] = field(default_factory=dict)   # our club id -> BSD team id
    promoted: list[int] = field(default_factory=list)      # our clubs now in this league
    relegated: list[int] = field(default_factory=list)     # our clubs no longer in it
    created: list[dict] = field(default_factory=list)      # BSD teams we have no club for
    review: list[tuple] = field(default_factory=list)


def league_plan(ours: list[dict], others: list[dict], teams: list[dict],
                overrides: dict[int, int]) -> LeaguePlan:
    """One league's BSD teams against our clubs. ours: clubs we have in this league;
    others: every other club we know (promoted sides are usually there already, from
    transfers). A club of ours that matches no team has gone down; a team that matches
    none of ours has come up."""
    out = LeaguePlan()
    sim = lambda a, b: club_similarity(a["name"], b["name"])
    for m in assign(ours, teams, sim):
        tid = overrides.get(m.left["tm_id"]) or (m.right["id"] if m.status == "auto" else None)
        if tid:
            out.links[m.left["id"]] = tid
        elif m.right is None or m.score < 60:
            out.relegated.append(m.left["id"])
        else:
            out.review.append((m.left["name"], m.right["name"], round(m.score)))
    linked = set(out.links.values())
    left = [t for t in teams if t["id"] not in linked]
    for m in assign(left, others, lambda t, c: sim(c, t)):
        if m.status == "auto":
            out.links[m.right["id"]] = m.left["id"]
            out.promoted.append(m.right["id"])
        else:
            out.created.append(m.left)
    for c in others:  # an override can point a club we hadn't placed at a team
        tid = overrides.get(c.get("tm_id"))
        if tid and c["id"] not in out.links and any(t["id"] == tid for t in teams):
            out.links[c["id"]] = tid
            out.promoted.append(c["id"])
            out.created = [t for t in out.created if t["id"] != tid]
    return out


def link_clubs(conn, api: Bsd, season: int = CURRENT_SEASON) -> dict:
    """Which clubs are in the top five this season, linked to their BSD team. Promoted
    clubs join (created from BSD when we have never seen them), relegated ones leave, and
    their players drop out of the top five until a squad lists them again."""
    leagues = top5_leagues(list(api.pages("leagues/", include_inactive="true")))
    with conn.cursor() as cur:
        cur.execute("select id, tm_club_id, name, tm_competition, current_top5, bsd_team_id from clubs")
        clubs = [dict(zip(["id", "tm_id", "name", "league", "top5", "bsd"], r)) for r in cur.fetchall()]
    overrides = read_overrides()
    links, promoted, relegated, review, created = {}, [], [], [], 0
    with conn.cursor() as cur:
        for code, league_id in leagues.items():
            season_id = league_seasons(api, league_id).get(season)
            teams = [{"id": t["id"], "name": t["name"]}
                     for t in api.pages("teams/", league_id=league_id, season_id=season_id)]
            if len(teams) < 16:  # a partial list would relegate half the league
                review.append((code, f"only {len(teams)} teams from BSD, left as they were", 0))
                links.update({c["id"]: c["bsd"] for c in clubs if c["top5"] and c["league"] == code})
                continue
            ours = [c for c in clubs if c["top5"] and c["league"] == code]
            others = [c for c in clubs if not c["top5"]]
            lp = league_plan(ours, others, teams, overrides)
            for t in lp.created:
                cur.execute("""insert into clubs (name, tm_competition, current_top5, bsd_team_id)
                               values (%s, %s, true, null) returning id""", (t["name"], code))
                lp.links[cur.fetchone()[0]] = t["id"]
                created += 1
            for cid in lp.promoted:
                cur.execute("update clubs set tm_competition = %s where id = %s", (code, cid))
            links.update(lp.links)
            promoted += lp.promoted
            relegated += lp.relegated
            review += lp.review
        cur.execute("update clubs set bsd_team_id = null where bsd_team_id is not null")
        live = {c: t for c, t in links.items() if t}
        cur.executemany("update clubs set bsd_team_id = %s, current_top5 = true where id = %s",
                        [(t, c) for c, t in live.items()])
        cur.execute("update clubs set current_top5 = false where id = any(%s)", (relegated,))
        cur.execute("""update players set current_top5 = false, club_as_of = current_date,
                       club_source = 'bsd' where club_id = any(%s) and current_top5""", (relegated,))
    conn.commit()
    names = {c["id"]: c["name"] for c in clubs}
    return {"leagues": leagues, "clubs_linked": len(live), "promoted": [names[c] for c in promoted],
            "created": created, "relegated": [names[c] for c in relegated], "clubs_review": review}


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
        # moves to log before the clubs change: a new club, or out of the top five
        cur.execute("select mercato_id, club_id, coalesce(current_top5, false) from players "
                    "where mercato_id = any(%s)", ([m for _, m in p.moves] + list(p.left),))
        was = {m: (c, top5) for m, c, top5 in cur.fetchall()}
        logged = [(m, was[m][0], c, today) for c, m in p.moves
                  if m in was and was[m][0] is not None and was[m][0] != c]
        logged += [(m, was[m][0], None, today) for m in p.left if m in was and was[m][1]]
        cur.executemany("""insert into club_moves (mercato_id, from_club_id, to_club_id, detected_on)
                           values (%s, %s, %s, %s) on conflict do nothing""", logged)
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
            "new_ids": len(p.new_ids), "left_top5": len(p.left), "club_moves": len(logged), "unmatched": len(p.unmatched),
            "requests": api.requests_made, "review_file": str(review)}


if __name__ == "__main__":
    from mercato.db import connect, job_run

    api = Bsd(budget=400)
    with connect() as conn, job_run(conn, "bsd_squads") as stats:
        result = run(conn, api)
        stats["requests"] = api.requests_made
        stats["rows_written"] = result["moved_or_confirmed"]
    print(result)
