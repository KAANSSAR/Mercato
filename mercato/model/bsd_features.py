"""Per-90 match stats from Bzzoiro Sports Data (BSD) for the rating, at a point in time.

For each (player, as_of) the same three-year window and weights as the rest of the rating
(1, 0.75, 0.5 towards the recent), shrunk towards his position's average for small samples
so a few good games don't make a creator. Matches only count once a player is linked
(id_map.bsd_player_id); seasons BSD hasn't backfilled yet simply aren't there, and the
rating leans on the Transfermarkt-based parts for them.

xG and xA: BSD leaves them empty when a player had no shot or chance, so in a match with
an xG feed an empty value is 0; in a match without one it's unknown.
"""

import itertools

import numpy as np
import pandas as pd

from mercato.model.features import RECENCY, YEARS

K_MINUTES = 900.0   # shrinkage, as for goals and assists
MIN_MINUTES = 450   # fewer weighted minutes than this and a BSD stat says nothing yet
STATS = ["xg", "xa", "key_passes", "big_chances", "prog_carries", "tackles_won",
         "interceptions", "recoveries", "aerials_won", "clearances", "goals_prevented"]
XG_STATS = ("xg", "xa")


def load_bsd(conn) -> pd.DataFrame:
    """One row per player per match, keyed by the Transfermarkt player id the model uses."""
    sql = """
        select i.tm_player_id as player_id, e.kickoff as date, b.minutes,
               b.xg, b.xa, b.key_passes,
               (b.stats->>'big_chance_created')::float as big_chances,
               (b.stats->>'progressive_ball_carries_count')::float as prog_carries,
               (b.stats->>'won_tackle')::float as tackles_won,
               (b.stats->>'interception')::float as interceptions,
               (b.stats->>'ball_recovery')::float as recoveries,
               (b.stats->>'aerial_won')::float as aerials_won,
               (b.stats->>'total_clearance')::float as clearances,
               (b.stats->>'goals_prevented')::float as goals_prevented,
               (e.home_xg is not null or e.away_xg is not null) as has_xg
        from bsd_player_match b
        join bsd_events e using (bsd_event_id)
        join id_map i on i.mercato_id = b.mercato_id
        where i.tm_player_id is not null and b.minutes > 0"""
    with conn.cursor() as cur:
        cur.execute(sql)
        cols = [c.name for c in cur.description]
        df = pd.DataFrame(cur.fetchall(), columns=cols)
    return prepare_bsd(df)


def load_expert(conn) -> pd.DataFrame:
    """BSD's overall rating for today's players (the "with expert ratings" variant only)."""
    with conn.cursor() as cur:
        cur.execute("""select i.tm_player_id as player_id, f.rating from bsd_player_profile f
                       join id_map i on i.bsd_player_id = f.bsd_player_id
                       where i.tm_player_id is not null and f.rating is not null""")
        return pd.DataFrame(cur.fetchall(), columns=["player_id", "expert_raw"])


def prepare_bsd(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["date"] = pd.to_datetime(df["date"], utc=True).dt.tz_localize(None).astype("datetime64[ns]")
    for c in STATS:
        df[c] = pd.to_numeric(df.get(c), errors="coerce")
    has = df.get("has_xg", pd.Series(False, index=df.index)).fillna(False).astype(bool)
    for c in XG_STATS:  # empty in a match with an xG feed means none
        df.loc[has & df[c].isna(), c] = 0.0
    df["has_xg"] = has
    # counting stats: empty means none
    for c in STATS:
        if c not in XG_STATS and c != "goals_prevented":
            df[c] = df[c].fillna(0.0)
    df["minutes"] = pd.to_numeric(df["minutes"], errors="coerce").fillna(0.0)
    return df[df["minutes"] > 0].sort_values(["player_id", "date"]).reset_index(drop=True)


def window_features(rows: pd.DataFrame, bsd: pd.DataFrame, gm: dict | None = None,
                    recency: tuple = RECENCY) -> tuple[pd.DataFrame, dict]:
    """bsd_minutes_w (weighted minutes with BSD stats), xg_minutes_w (with an xG feed) and
    <stat>90 for each stat, shrunk towards the position average. gm carries the position
    averages from the reference pool so later frames use the same yardstick."""
    pids = bsd["player_id"].to_numpy()
    spans = {}
    if len(pids):
        cut = np.flatnonzero(np.r_[True, pids[1:] != pids[:-1], True])
        spans = {pids[s]: (s, e) for s, e in itertools.pairwise(cut)}
    dates = bsd["date"].to_numpy()
    mins = bsd["minutes"].to_numpy(float)
    has = bsd["has_xg"].to_numpy(bool)
    vals = {c: bsd[c].to_numpy(float) for c in STATS}
    year = np.timedelta64(365, "D")
    n = len(rows)
    mw, xw = np.zeros(n), np.zeros(n)
    tot = {c: np.zeros(n) for c in STATS}
    base = {c: np.zeros(n) for c in STATS}  # minutes behind each stat (some can be missing)
    for i, (pid, as_of) in enumerate(zip(rows["player_id"], pd.to_datetime(rows["as_of"]))):
        s, e = spans.get(pid, (0, 0))
        if e <= s:
            continue
        t = np.datetime64(as_of, "ns")
        d = dates[s:e]
        lo, hi = np.searchsorted(d, t - YEARS * year), np.searchsorted(d, t)
        if hi <= lo:
            continue
        k = ((t - d[lo:hi]) // year).astype(int).clip(0, YEARS - 1)
        w = np.asarray(recency)[k]
        m = mins[s + lo:s + hi] * w
        mw[i] = m.sum()
        xw[i] = m[has[s + lo:s + hi]].sum()
        for c in STATS:
            v = vals[c][s + lo:s + hi]
            ok = ~np.isnan(v)
            tot[c][i] = (v[ok] * w[ok]).sum()
            base[c][i] = m[ok].sum()
    out = pd.DataFrame({"bsd_minutes_w": mw, "xg_minutes_w": xw}, index=rows.index)
    raw = {c: np.divide(tot[c] * 90, base[c], out=np.full(n, np.nan), where=base[c] > 0)
           for c in STATS}
    groups = rows["group"].to_numpy()
    if gm is None:
        gm = {}
        for c in STATS:
            ok = base[c] >= MIN_MINUTES
            gm[c] = {g: float(np.average(raw[c][ok & (groups == g)],
                                         weights=base[c][ok & (groups == g)]))
                     for g in set(groups) if (ok & (groups == g)).any()}
    for c in STATS:
        prior = np.array([gm.get(c, {}).get(g, np.nan) for g in groups])
        shrunk = (base[c] * np.nan_to_num(raw[c]) + K_MINUTES * prior) / (base[c] + K_MINUTES)
        out[f"{c}90"] = np.where(base[c] >= MIN_MINUTES, shrunk, np.nan)
    return out, gm
