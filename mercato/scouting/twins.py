"""Twin Finder: whose season, or whose game overall, is closest to a player's?

    uv run python -m mercato.scouting.twins --dry                  # build and print only
    uv run python -m mercato.scouting.twins --dry --show "Pedri"   # also print his twins
    uv run python -m mercato.scouting.twins                        # also save to Postgres

Every top-five league season since 2015-16 with at least MIN_MINUTES league and cup
minutes becomes a profile of METRICS (seasons from POOL_MINUTES up are the pool twins come
from; shorter ones, down to MIN_MINUTES, still get twins of their own, so a breakthrough
teenager can be looked up, but are never offered as anyone's twin), all from that season alone and all from data we
already hold (Transfermarkt appearances and Mercato's club Elo). No tackles, passes or
dribbles yet: those arrive with API-Football Pro, and the metric list grows with them.

Each metric is turned into a z-score against players of the same line in the same
season, so a 2016 season and a 2026 season are measured against their own peers, and a
defender's goals are judged against defenders'. The twin of a season is the nearest
other season of the same line:

    distance = sqrt( sum over metrics of (z_player - z_other)^2 )

Overall, each player's seasons are averaged (weighted by minutes) into one career
profile and compared the same way, against everyone or against current top-five players
only. Nearest neighbours only: no model, no weights, nothing fitted, so the answer can
be checked by hand from the numbers shown.
"""

import argparse
import json

import numpy as np
import pandas as pd

MIN_MINUTES = 450    # enough to get twins of his own
POOL_MINUTES = 900   # enough to be someone's twin (a regular's season)
FIRST_SEASON_END = 2016  # 2015-16, the first season with three years of history behind it
TOP_K = 10
Z_CAP = 3.5
# key, label, how to read it (higher is always better)
METRICS = [
    ("g90", "Goals per 90", "opponent-adjusted"),
    ("a90", "Assists per 90", "opponent-adjusted"),
    ("share", "Share of club minutes", "how much he played"),
    ("impact", "Results above expected", "his team's points above Elo, when he played"),
    ("defence", "Goals kept out", "his team's goals conceded below Elo, when he played"),
    ("opposition", "Opposition strength", "average Elo of the teams he faced"),
    ("team_level", "Team strength", "average Elo of the teams he played for"),
]
KEYS = [m[0] for m in METRICS]


def season_label(end_year: int) -> str:
    return f"{end_year - 1}-{str(end_year)[2:]}"


# ---------- profiles ----------

def profiles(f: pd.DataFrame) -> pd.DataFrame:
    """One row per player-season from one-season features (model.value.base_features with
    ONE_SEASON): the metrics plus who, where and when."""
    p = pd.DataFrame({
        "player_id": f["player_id"].astype(int).to_numpy(),
        "season": pd.to_datetime(f["as_of"]).dt.year.to_numpy(),
        "club_id": f["club_id"].to_numpy(),
        "league": f["league"].to_numpy(),
        "group": f["group"].to_numpy(),
        "line": f["line"].to_numpy() if "line" in f else f["group"].to_numpy(),
        "age": f["age"].to_numpy(dtype=float),
        "minutes": f["minutes_y0"].to_numpy(dtype=float),
        "g90": f["g90"].to_numpy(dtype=float),
        "a90": f["a90"].to_numpy(dtype=float),
        "share": f["share_1y"].to_numpy(dtype=float),
        "impact": f["impact"].to_numpy(dtype=float),
        "defence": f["defence"].to_numpy(dtype=float),
        "opposition": f["opposition"].to_numpy(dtype=float),
        "team_level": f["team_level"].to_numpy(dtype=float),
    })
    return p[p["minutes"] >= MIN_MINUTES].reset_index(drop=True)


def standardise(p: pd.DataFrame) -> pd.DataFrame:
    """z-scores (median and scaled MAD, capped) and percentiles within line and season,
    both measured on the pool (POOL_MINUTES and up), so short seasons are scored against
    regulars without moving the yardstick."""
    p = p.copy()
    p["in_pool"] = p["minutes"] >= POOL_MINUTES
    for k in KEYS:
        z = np.zeros(len(p))
        pct = np.zeros(len(p), dtype=int)
        for _, g in p.groupby(["line", "season"]):
            ref = g.loc[g["in_pool"], k].to_numpy(dtype=float)
            if len(ref) < 2:
                ref = g[k].to_numpy(dtype=float)
            med = np.median(ref)
            scale = np.median(np.abs(ref - med)) * 1.4826
            if scale <= 1e-9:
                scale = ref.std() or 1.0
            x = g[k].to_numpy(dtype=float)
            pos = p.index.get_indexer(g.index)
            z[pos] = np.clip((x - med) / scale, -Z_CAP, Z_CAP)
            srt = np.sort(ref)
            below = np.searchsorted(srt, x, side="left")
            upto = np.searchsorted(srt, x, side="right")
            pct[pos] = np.clip(np.round((below + upto) / 2 / len(srt) * 100), 1, 100).astype(int)
        p[f"z_{k}"] = z
        p[f"p_{k}"] = pct
    return p


def careers(p: pd.DataFrame) -> pd.DataFrame:
    """Each player's seasons averaged into one profile, weighted by minutes; the line is
    the one he played most minutes in."""
    zc = [f"z_{k}" for k in KEYS]
    w = p["minutes"]
    agg = p[zc + KEYS].mul(w, axis=0).groupby(p["player_id"]).sum().div(
        w.groupby(p["player_id"]).sum(), axis=0)
    main = (p.groupby(["player_id", "line"])["minutes"].sum().reset_index()
            .sort_values("minutes", ascending=False).drop_duplicates("player_id")
            .set_index("player_id")["line"])
    last = p.sort_values("season").groupby("player_id").tail(1).set_index("player_id")
    pool = p.groupby("player_id")["in_pool"].any() if "in_pool" in p else True
    out = agg.assign(line=main, seasons=p.groupby("player_id").size(), in_pool=pool,
                     minutes=w.groupby(p["player_id"]).sum(),
                     first=p.groupby("player_id")["season"].min(),
                     last=last["season"], club_id=last["club_id"], group=last["group"])
    # percentiles of the career profile among careers of the same line
    for k in KEYS:
        out[f"p_{k}"] = (out.groupby("line")[f"z_{k}"].rank(pct=True) * 100).round().astype(int)
    return out.reset_index()


# ---------- nearest neighbours ----------

def nearest(Z: np.ndarray, owner: np.ndarray, k: int = TOP_K,
            candidates: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray]:
    """For each row of Z, the k nearest other rows (Euclidean), never from the same owner
    (a player can't be his own twin) and only among candidates if given. Returns
    (indices, distances), padded with -1 and inf when there are fewer than k."""
    n = len(Z)
    allowed = np.ones(n, dtype=bool) if candidates is None else candidates.astype(bool)
    idx = np.full((n, k), -1, dtype=int)
    dist = np.full((n, k), np.inf)
    sq = (Z ** 2).sum(axis=1)
    for s in range(0, n, 512):  # in blocks, so memory stays small
        e = min(n, s + 512)
        d2 = sq[s:e, None] + sq[None, :] - 2 * Z[s:e] @ Z.T
        d2[:, ~allowed] = np.inf
        d2[owner[s:e, None] == owner[None, :]] = np.inf
        kk = min(k, n)
        part = np.argpartition(d2, kk - 1, axis=1)[:, :kk]
        pd2 = np.take_along_axis(d2, part, axis=1)
        order = np.argsort(pd2, axis=1)
        part, pd2 = np.take_along_axis(part, order, axis=1), np.take_along_axis(pd2, order, axis=1)
        ok = np.isfinite(pd2)
        idx[s:e, :kk] = np.where(ok, part, -1)
        dist[s:e, :kk] = np.where(ok, np.sqrt(np.clip(pd2, 0, None)), np.inf)
    return idx, dist


def twins_by_line(table: pd.DataFrame, owner_col: str, k: int = TOP_K,
                  candidates: pd.Series | None = None, per_owner: int = 1) -> pd.DataFrame:
    """Nearest neighbours within each line. Returns one row per (row, rank). At most
    per_owner rows of the same other player, so one player's five seasons can't fill the
    whole top five."""
    zc = [f"z_{c}" for c in KEYS]
    out = []
    for line, t in table.groupby("line"):
        Z = t[zc].to_numpy(dtype=float)
        cand = None if candidates is None else candidates.loc[t.index].to_numpy()
        owners = t[owner_col].to_numpy()
        idx, dist = nearest(Z, owners, k * 6, cand)
        pos = t.index.to_numpy()
        for r in range(idx.shape[1]):
            ok = idx[:, r] >= 0
            out.append(pd.DataFrame({"row": pos[ok], "raw": r, "twin_row": pos[idx[ok, r]],
                                     "twin_owner": owners[idx[ok, r]], "distance": dist[ok, r]}))
    if not out:
        return pd.DataFrame(columns=["row", "rank", "twin_row", "distance"])
    o = pd.concat(out, ignore_index=True).sort_values(["row", "raw"])
    o = o[o.groupby(["row", "twin_owner"]).cumcount() < per_owner]
    o["rank"] = o.groupby("row").cumcount() + 1
    return o[o["rank"] <= k][["row", "rank", "twin_row", "distance"]].reset_index(drop=True)


# ---------- build and save ----------

def build(d) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Season profiles and career profiles from the Transfermarkt data (model.train.load)."""
    from mercato.model.projection import ONE_SEASON, snapshot_rows
    from mercato.model.train import _player_info
    from mercato.model.value import base_features

    info = _player_info(d)
    cutoff = pd.to_datetime(d.apps["date"]).max() + pd.Timedelta(days=1)
    rows = snapshot_rows(d.apps, d.clubs, info, cutoff, min_minutes=MIN_MINUTES)
    rows = rows[pd.to_datetime(rows["as_of"]).dt.year >= FIRST_SEASON_END].reset_index(drop=True)
    f, _ = base_features(d, rows, None, ONE_SEASON)
    f["line"] = rows["line"].to_numpy() if "line" in rows else f["group"]
    seasons = standardise(profiles(f))
    return seasons, careers(seasons)


def save(seasons: pd.DataFrame, career: pd.DataFrame, active_tm: set[int] | None = None) -> dict:
    from psycopg.types.json import Jsonb

    from mercato.db import connect

    with connect() as conn, conn.cursor() as cur:
        cur.execute("select tm_player_id, mercato_id from id_map where tm_player_id is not null")
        mid = dict(cur.fetchall())
        cur.execute("select tm_club_id, id from clubs where tm_club_id is not null")
        cid = dict(cur.fetchall())
        if active_tm is None:
            cur.execute("select i.tm_player_id from players p join id_map i using (mercato_id) "
                        "where p.current_top5 and i.tm_player_id is not null")
            active_tm = {r[0] for r in cur.fetchall()}

        s = seasons[seasons["player_id"].isin(mid)].reset_index(drop=True)
        c = career[career["player_id"].isin(mid)].reset_index(drop=True)
        s_tw = twins_by_line(s, "player_id", candidates=s["in_pool"])
        c_tw = twins_by_line(c, "player_id", candidates=c["in_pool"])
        c_act = twins_by_line(c, "player_id", candidates=c["in_pool"] & c["player_id"].isin(active_tm))

        def metrics(r) -> dict:
            return {k: {"v": round(float(r[k]), 4), "z": round(float(r[f"z_{k}"]), 3),
                        "p": int(r[f"p_{k}"])} for k in KEYS}

        prof = [(mid[int(r.player_id)], int(r.season), cid.get(int(r.club_id)) if pd.notna(r.club_id) else None,
                 r.league, r.group, r.line, round(float(r.age), 1), int(r.minutes),
                 Jsonb(metrics(r._asdict()) | {"pool": bool(r.in_pool)}))
                for r in s.itertuples()]
        prof += [(mid[int(r.player_id)], 0, cid.get(int(r.club_id)) if pd.notna(r.club_id) else None,
                  None, r.group, r.line, None, int(r.minutes),
                  Jsonb(metrics(r._asdict()) | {"seasons": int(r.seasons),
                                                "first": int(r.first), "last": int(r.last)}))
                 for r in c.itertuples()]

        def rows_for(tw, table, pool, season_of_row):
            return [(mid[int(table.at[r.row, "player_id"])], season_of_row(r.row), pool, int(r.rank),
                     mid[int(table.at[r.twin_row, "player_id"])], season_of_row(r.twin_row),
                     round(float(r.distance), 3))
                    for r in tw.itertuples()]

        tw = rows_for(s_tw, s, "all", lambda i: int(s.at[i, "season"]))
        tw += rows_for(c_tw, c, "all", lambda i: 0)
        tw += rows_for(c_act, c, "active", lambda i: 0)

        cur.execute("delete from twins")
        cur.execute("delete from player_seasons")
        with conn.pipeline():
            cur.executemany(
                "insert into player_seasons (mercato_id, season, club_id, league, position_group, "
                "line, age, minutes, metrics) values (%s, %s, %s, %s, %s, %s, %s, %s, %s)", prof)
            cur.executemany(
                "insert into twins (mercato_id, season, pool, rank, twin_mercato_id, twin_season, "
                "distance) values (%s, %s, %s, %s, %s, %s, %s)", tw)
        conn.commit()
    return {"season_profiles": len(s), "career_profiles": len(c), "twins": len(tw)}


def show(seasons: pd.DataFrame, career: pd.DataFrame, names: dict, who: str) -> None:
    ids = [pid for pid, n in names.items() if who.lower() in str(n).lower()]
    if not ids:
        print(f"no player matching {who!r}")
        return
    pid = ids[0]
    s = seasons.reset_index(drop=True)
    tw = twins_by_line(s, "player_id", k=5, candidates=s["in_pool"])
    for i in s.index[s["player_id"] == pid]:
        print(f"\n{names[pid]} {season_label(int(s.at[i, 'season']))}")
        for r in tw[tw["row"] == i].itertuples():
            j = r.twin_row
            print(f"  #{r.rank} {names.get(s.at[j, 'player_id'])} "
                  f"{season_label(int(s.at[j, 'season']))}  d {r.distance:.2f}")
    c = career.reset_index(drop=True)
    ct = twins_by_line(c, "player_id", k=5, candidates=c["in_pool"])
    i = c.index[c["player_id"] == pid]
    if len(i):
        print(f"\n{names[pid]} overall")
        for r in ct[ct["row"] == i[0]].itertuples():
            print(f"  #{r.rank} {names.get(c.at[r.twin_row, 'player_id'])}  d {r.distance:.2f}")


def main():
    from mercato.model.train import load

    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true", help="build and print only")
    ap.add_argument("--show", help="print the twins of a player whose name contains this")
    args = ap.parse_args()
    d = load()
    seasons, career = build(d)
    print(json.dumps({"season_profiles": len(seasons), "career_profiles": len(career),
                      "seasons": sorted(map(int, seasons["season"].unique()))}))
    if args.show:
        show(seasons, career, dict(zip(d.players["player_id"], d.players["name"])), args.show)
    if not args.dry:
        print(save(seasons, career))


if __name__ == "__main__":
    main()
