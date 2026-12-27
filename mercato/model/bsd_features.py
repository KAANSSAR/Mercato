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
# per 90. padj_*: defensive actions scaled to how much of the ball the opponent had (a
# defender at a side that dominates the ball gets fewer chances to make them); prevention:
# the xG the opponent usually makes minus what it made with him on, shared with his team
STATS = ["xg", "xa", "key_passes", "big_chances", "prog_carries", "tackles_won",
         "interceptions", "recoveries", "aerials_won", "clearances", "goals_prevented",
         "padj_tackles", "padj_interceptions", "padj_recoveries", "errors", "blocks",
         "prevention"]
XG_STATS = ("xg", "xa")
# stats only matches re-pulled for model v3.1 have (stats_v 2); unknown, not 0, before that
V2_STATS = ("errors", "blocks")
NAN_OK = XG_STATS + V2_STATS + ("goals_prevented", "prevention")
# success rates: (made, tried, shrinkage in attempts). How well he defends, not how often he
# has to: StatsBomb's tackle against dribbled-past share, aerial and duel win shares, and the
# passing a market that pays for ball-playing defenders looks at
RATIOS = {
    "tackle_pct": ("tackles", "dribbled_past", 15),
    "aerial_pct": ("aerials_won", "aerials_lost", 20),
    "duel_pct": ("duels_won", "duels_lost", 40),
    "pass_pct": ("passes_accurate", "passes", 300),
    "long_pct": ("long_balls_accurate", "long_balls", 40),
    "cross_pct": ("crosses_accurate", "crosses", 20),
}
TOTAL_DEN = ("pass_pct", "long_pct", "cross_pct")  # tried is the total, not the failures
MIN_TRIED = 3
K_STAT = {"prevention": 1800.0, "errors": 1800.0}  # shared with the team, or rare: shrink harder
PADJ_CAP = (0.5, 2.0)  # a 25% possession opponent halves his actions, a 75% one doubles them
NEW_COLS = ["duels_won", "duels_lost", "aerials_lost", "dribbled_past", "tackles", "passes",
            "passes_accurate", "long_balls", "long_balls_accurate", "crosses",
            "crosses_accurate", "errors_shot", "errors_goal", "blocks"]


def load_bsd(conn) -> pd.DataFrame:
    """One row per player per match, keyed by the Transfermarkt player id the model uses,
    with his team's share of the ball (from touches), the xG it conceded and what the
    opponent usually makes. Two plain queries, put together here: the free database can't
    do the window and joins over every player-match in reasonable time."""
    sql = f"""
        select i.tm_player_id as player_id, b.bsd_event_id, b.bsd_team_id, e.kickoff as date,
               e.season, e.stats_v, e.home_bsd_id, e.away_bsd_id, e.home_xg, e.away_xg,
               b.minutes, b.xg, b.xa, b.key_passes, b.big_chances, b.prog_carries,
               b.tackles_won, b.interceptions, b.recoveries, b.aerials_won, b.clearances,
               b.goals_prevented, {", ".join("b." + c for c in NEW_COLS)}
        from bsd_player_match b
        join bsd_events e using (bsd_event_id)
        join id_map i on i.mercato_id = b.mercato_id
        where i.tm_player_id is not null and b.minutes > 0"""
    with conn.cursor() as cur:
        cur.execute(sql)
        cols = [c.name for c in cur.description]
        df = pd.DataFrame(cur.fetchall(), columns=cols)
        # every player's touches, linked or not, for each side's share of the ball
        cur.execute("""select bsd_event_id, bsd_team_id, sum(touches)::float as t
                       from bsd_player_match group by 1, 2""")
        touches = pd.DataFrame(cur.fetchall(), columns=["bsd_event_id", "bsd_team_id", "t"])
    return prepare_bsd(add_context(df, touches))


def add_context(df: pd.DataFrame, touches: pd.DataFrame) -> pd.DataFrame:
    """team_poss (his side's share of the match's touches), xga (the xG his side conceded)
    and opp_xgf (the opponent's average xG for that season) on each player-match row."""
    if not len(df):
        return df
    df = df.copy()
    tot = touches.groupby("bsd_event_id")["t"].transform("sum")
    touches = touches.assign(team_poss=touches["t"] / tot.where(tot > 0))
    df = df.merge(touches[["bsd_event_id", "bsd_team_id", "team_poss"]],
                  on=["bsd_event_id", "bsd_team_id"], how="left")
    home = df["bsd_team_id"] == df["home_bsd_id"]
    hx, ax = pd.to_numeric(df["home_xg"], errors="coerce"), pd.to_numeric(df["away_xg"], errors="coerce")
    df["xga"] = np.where(home, ax, hx)
    df["opp_id"] = np.where(home, df["away_bsd_id"], df["home_bsd_id"])
    ev = df.drop_duplicates("bsd_event_id")
    xgf = pd.concat([ev[["season", "home_bsd_id"]].set_axis(["season", "team"], axis=1).assign(xg=hx[ev.index]),
                     ev[["season", "away_bsd_id"]].set_axis(["season", "team"], axis=1).assign(xg=ax[ev.index])])
    attack = xgf.dropna().groupby(["season", "team"])["xg"].mean().rename("opp_xgf").reset_index()
    df = df.merge(attack, left_on=["season", "opp_id"], right_on=["season", "team"], how="left")
    df["has_xg"] = hx.notna().to_numpy() | ax.notna().to_numpy()
    return df.drop(columns=["team", "opp_id"])


def load_expert(conn) -> pd.DataFrame:
    """BSD's overall rating for today's players (the "with expert ratings" variant only)."""
    with conn.cursor() as cur:
        cur.execute("""select i.tm_player_id as player_id, f.rating from bsd_player_profile f
                       join id_map i on i.bsd_player_id = f.bsd_player_id
                       where i.tm_player_id is not null and f.rating is not null""")
        return pd.DataFrame(cur.fetchall(), columns=["player_id", "expert_raw"])


def _num(df: pd.DataFrame, c: str) -> pd.Series:
    return pd.to_numeric(df[c], errors="coerce") if c in df else pd.Series(np.nan, index=df.index)


def prepare_bsd(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["date"] = pd.to_datetime(df["date"], utc=True).dt.tz_localize(None).astype("datetime64[ns]")
    v2 = _num(df, "stats_v").fillna(1).to_numpy() >= 2
    for c in NEW_COLS:  # empty means none in a re-pulled match, unknown in an older one
        df[c] = _num(df, c).fillna(0.0).where(v2)
    has = df.get("has_xg", pd.Series(False, index=df.index)).fillna(False).astype(bool)
    df["has_xg"] = has
    for c in ["xg", "xa", "key_passes", "big_chances", "prog_carries", "tackles_won",
              "interceptions", "recoveries", "aerials_won", "clearances", "goals_prevented"]:
        df[c] = _num(df, c)
    for c in XG_STATS:  # empty in a match with an xG feed means none
        df.loc[has & df[c].isna(), c] = 0.0
    for c in ["key_passes", "big_chances", "prog_carries", "tackles_won", "interceptions",
              "recoveries", "aerials_won", "clearances"]:
        df[c] = df[c].fillna(0.0)
    # BSD only tracks progressive carries from the 2026/27 season: before that every player
    # in a match gets 0, which read as "never carries the ball forward" (Rice 0.06 a game,
    # 100th percentile). A match where nobody has one has no carries feed: unknown, not 0
    if "bsd_event_id" in df:
        fed = df.groupby("bsd_event_id")["prog_carries"].transform("sum") > 0
        df["prog_carries"] = df["prog_carries"].where(fed)
    # possession: the opponent's share of the touches; without it, no adjustment
    opp = 1 - _num(df, "team_poss")
    factor = (0.5 / opp.where(opp > 0)).clip(*PADJ_CAP).fillna(1.0)
    for c, src in (("padj_tackles", "tackles_won"), ("padj_interceptions", "interceptions"),
                   ("padj_recoveries", "recoveries")):
        df[c] = df[src] * factor
    df["errors"] = df["errors_shot"] + 3 * df["errors_goal"]
    # shot prevention: what the opponent usually makes, minus what it made in this match
    # (scaled by his minutes, so per 90 it's the minute-weighted average over his matches)
    df["prevention"] = (_num(df, "opp_xgf") - _num(df, "xga")) * _num(df, "minutes").fillna(0) / 90
    if "tackles" in df:  # tackles tried: the total when BSD sends it, else the ones won
        df["tackles"] = df["tackles"].where(df["tackles"] > 0, df["tackles_won"].where(v2))
    df["minutes"] = _num(df, "minutes").fillna(0.0)
    for c in STATS + NEW_COLS:
        if c not in df:
            df[c] = np.nan
    return df[df["minutes"] > 0].sort_values(["player_id", "date"]).reset_index(drop=True)


def window_features(rows: pd.DataFrame, bsd: pd.DataFrame, gm: dict | None = None,
                    recency: tuple = RECENCY) -> tuple[pd.DataFrame, dict]:
    """bsd_minutes_w (weighted minutes with BSD stats), xg_minutes_w (with an xG feed) and
    <stat>90 for each stat, shrunk towards the position average, and each success rate in
    RATIOS, shrunk by attempts. gm carries the position averages from the reference pool so
    later frames use the same yardstick."""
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
    made_v, tried_v = {}, {}
    for r, (a, b, _) in RATIOS.items():
        made = bsd[a].to_numpy(float)
        other = bsd[b].to_numpy(float)
        made_v[r] = made
        tried_v[r] = other if r in TOTAL_DEN else made + other
    made_t = {r: np.zeros(n) for r in RATIOS}
    tried_t = {r: np.zeros(n) for r in RATIOS}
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
        for r in RATIOS:
            a, b = made_v[r][s + lo:s + hi], tried_v[r][s + lo:s + hi]
            ok = ~np.isnan(a) & ~np.isnan(b)
            made_t[r][i] = (a[ok] * w[ok]).sum()
            tried_t[r][i] = (b[ok] * w[ok]).sum()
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
        for r in RATIOS:  # pooled success rate in each position
            ok = tried_t[r] >= MIN_TRIED
            gm[r] = {g: float(made_t[r][ok & (groups == g)].sum() / tried_t[r][ok & (groups == g)].sum())
                     for g in set(groups)
                     if (ok & (groups == g)).any() and tried_t[r][ok & (groups == g)].sum() > 0}
    for c in STATS:
        k = K_STAT.get(c, K_MINUTES)
        prior = np.array([gm.get(c, {}).get(g, np.nan) for g in groups])
        shrunk = (base[c] * np.nan_to_num(raw[c]) + k * prior) / (base[c] + k)
        out[f"{c}90"] = np.where(base[c] >= MIN_MINUTES, shrunk, np.nan)
    for r, (_, _, k) in RATIOS.items():
        # a few attempts say little: pulled towards his position's rate by k attempts
        prior = np.array([gm.get(r, {}).get(g, np.nan) for g in groups])
        rate = (made_t[r] + k * prior) / (tried_t[r] + k)
        out[r] = np.where(tried_t[r] >= MIN_TRIED, rate, np.nan)
    return out, gm
