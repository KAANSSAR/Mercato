"""Mercato performance rating: how well a player plays for his position, 0 to 100.

On-pitch evidence only, over the last three years weighted 1, 0.75, 0.5 towards the recent:

- output: goals and assists per 90, each weighted by the opponent's Elo, shrunk towards
  the position average for small samples (from model.features.finish)
- impact: his team's results above what Elo expected, in the games he played, per 90
- defence: goals his team conceded below what Elo expected, in the games he played
- minutes: share of his club's minutes, best season and last season
- opposition: the average Elo of the opponents he played against (a Ligue 2 hat-trick
  isn't a Champions League one)
- team level: the average Elo of the teams he played for, minutes weighted. Until
  tackles, passing and saves arrive from API-Football, being a regular in a strong team
  is the best evidence we have for defenders and keepers. It counts only through minutes
  he actually played, never as a platform premium for the club he's at.

Each component is measured against regulars in his own position (strikers against
strikers): how many typical spreads above or below the typical regular, capped at four so
no single stat can run away with it. v2.0 used percentiles against everyone at a top-5
club, bench included, so every good player sat at 97 to 100 and the top couldn't be told
apart. Components are combined with weights per line; the combined score is ranked
against regulars in his position for the 0 to 100 rating shown on the site.

v3 adds match stats from Bzzoiro Sports Data (model.bsd_features), so defenders and keepers
are finally judged on their own actions rather than mostly on their team:

- output also counts expected goals and assists, so finishing luck matters less (the
  blend follows how much of his window has an xG feed)
- creation: key passes, big chances created and progressive carries per 90
- defending: tackles won, interceptions, recoveries, aerial duels won and clearances per 90
- goalkeeping: goals prevented per 90 (shots faced against what an average keeper concedes)
- expert (the "with expert ratings" variant only): BSD's overall player rating

v3.1 judges defenders on how well they defend, not how often they have to. Counting tackles
and interceptions rewarded centre-backs at weak sides who defend all game (v3.0 ranked
defenders worse than v2.8); StatsBomb found such counts barely relate to shots or goals
conceded. So, for defenders:

- duels: tackles against times dribbled past, aerial duels won, all defensive duels won
- defending: interceptions, recoveries and tackles per 90, scaled to how much of the ball
  the opponent had (possession-adjusted, from each side's share of the touches)
- prevention: the xG opponents usually make minus what they made with him on (shared
  with his team, so shrunk and capped like impact)
- errors: errors leading to a shot or a goal (a goal counts three times), against him
- on the ball: passing and long-ball accuracy and progressive carries for centre-backs;
  crossing, key passes and carries for full-backs

A part with no data for a player (no BSD match stats yet, or an older season) drops out
and his other parts share its weight, so nobody is marked down for a gap in the data.

Fixed, published weights rather than fitted ones, so the rating means the same thing on
every page and can't quietly learn the market's habits.
"""

import itertools

import numpy as np
import pandas as pd

from mercato.features.elo import EloParams
from mercato.model.features import GROUP_LINE, GROUPS, RECENCY, YEARS

COMPONENTS = ["output", "creation", "impact", "defence", "defending", "duels", "prevention",
              "errors", "on_ball", "goalkeeping", "minutes", "opposition", "team_level", "expert"]
# v2.8, kept for comparison (model.compare): Transfermarkt appearances and Elo only
WEIGHTS_V28 = {
    "ATT": {"output": 0.40, "impact": 0.10, "defence": 0.00, "minutes": 0.20,
            "opposition": 0.15, "team_level": 0.15},
    "MID": {"output": 0.25, "impact": 0.15, "defence": 0.05, "minutes": 0.20,
            "opposition": 0.15, "team_level": 0.20},
    "DEF": {"output": 0.05, "impact": 0.15, "defence": 0.20, "minutes": 0.20,
            "opposition": 0.15, "team_level": 0.25},
    "GK": {"output": 0.00, "impact": 0.10, "defence": 0.35, "minutes": 0.20,
           "opposition": 0.10, "team_level": 0.25},
}
# v3.0, kept for comparison: defenders on defensive action counts
WEIGHTS_V30 = {
    "ATT": {"output": 0.35, "creation": 0.10, "impact": 0.10, "minutes": 0.20,
            "opposition": 0.15, "team_level": 0.10},
    "MID": {"output": 0.20, "creation": 0.15, "impact": 0.10, "defence": 0.05,
            "defending": 0.10, "minutes": 0.20, "opposition": 0.10, "team_level": 0.10},
    "DEF": {"output": 0.05, "creation": 0.05, "impact": 0.10, "defence": 0.15,
            "defending": 0.20, "minutes": 0.20, "opposition": 0.10, "team_level": 0.15},
    "GK": {"impact": 0.05, "defence": 0.20, "goalkeeping": 0.25, "minutes": 0.20,
           "opposition": 0.10, "team_level": 0.20},
}
# v3.1: defenders on duel success, possession-adjusted actions, shot prevention, errors and
# the ball; midfielders get a little of the same
WEIGHTS = {
    "ATT": {"output": 0.35, "creation": 0.10, "impact": 0.10, "minutes": 0.20,
            "opposition": 0.15, "team_level": 0.10},
    "MID": {"output": 0.20, "creation": 0.15, "impact": 0.10, "defence": 0.05,
            "defending": 0.05, "duels": 0.05, "on_ball": 0.05, "minutes": 0.15,
            "opposition": 0.10, "team_level": 0.10},
    # v3.3: team-shared parts (impact, defence, prevention) 30% to 15%: at 30% every
    # defender at a side that concedes little was elite (Smolcic €60m against €4m)
    "DEF": {"output": 0.05, "impact": 0.05, "defence": 0.05, "duels": 0.20, "defending": 0.10,
            "prevention": 0.05, "errors": 0.05, "on_ball": 0.15, "minutes": 0.15,
            "opposition": 0.05, "team_level": 0.10},
    "GK": {"impact": 0.05, "defence": 0.20, "goalkeeping": 0.25, "minutes": 0.20,
           "opposition": 0.10, "team_level": 0.20},
}
# v3.6: holding midfielders judged on what a No. 6 does. On the midfield weights
# (35% output and creation) Tchouaméni, 99th percentile on duels and 95th on the ball, rated
# like an average midfielder because he doesn't score or make chances. Weights can be keyed
# by a position group as well as a line; a group's own weights win over its line's.
WEIGHTS_DM = {"output": 0.10, "creation": 0.10, "impact": 0.10, "defence": 0.05, "defending": 0.10,
              "duels": 0.10, "on_ball": 0.15, "minutes": 0.15, "opposition": 0.05, "team_level": 0.10}
# checked against v3.5 (model check, Dec 2026): midfield beyond 50% of Transfermarkt 29% to
# 28%, holding midfielders -8% to -7%, Tchouaméni €47m to €65m, the rest of the market unchanged
WEIGHTS["DM"] = WEIGHTS_DM
# v3.1, kept for comparison: defenders 30% on team-shared parts
WEIGHTS_V31 = {**WEIGHTS, "DEF": {"output": 0.05, "impact": 0.10, "defence": 0.10, "duels": 0.15,
                                  "defending": 0.05, "prevention": 0.10, "errors": 0.05,
                                  "on_ball": 0.10, "minutes": 0.15, "opposition": 0.05,
                                  "team_level": 0.10}}
EXPERT_SHARE = 0.20  # with expert ratings: BSD's rating takes this share, the rest scale down
WEIGHTS_EXPERT = {ln: {**{c: x * (1 - EXPERT_SHARE) for c, x in w.items()}, "expert": EXPERT_SHARE}
                  for ln, w in WEIGHTS.items()}
XG_BLEND = 0.5  # with a full xG window, output is half goals and assists, half xG and xA
# goals and assists in the output component, by line
OUTPUT_MIX = {"ATT": (1.0, 0.75), "MID": (1.0, 1.0), "DEF": (1.0, 1.0), "GK": (0.0, 0.0)}
# Impact and defence are team results in his games: shared with ten teammates, so they
# need more games before they say much about him (v2.5 put Getafe's whole defensive
# season on Juan Iglesias, and one Hoffenheim season on Wouter Burger)
K_GAMES = 30.0  # shrinkage for impact and defence, in full games
TEAM_Z_CAP = 2.5
# rare events: one or two errors put a player at the floor of any spread (Alexander-Arnold
# €8m against €60m), so they can only move him two spreads either way
RARE_Z_CAP = 2.0
RARE = ("errors",)
TEAM_SHARED = ("impact", "defence", "prevention")
# typical spreads of the stats blended inside a component, so a pass share (spread ~0.05)
# and carries per 90 (~1) count alike; the component itself is then scored by position
SPREAD = {"tackle_pct": 0.12, "aerial_pct": 0.12, "duel_pct": 0.08, "pass_pct": 0.05,
          "long_pct": 0.10, "cross_pct": 0.10, "prog_carries90": 1.0, "key_passes90": 0.4}
DUELS = {"CB": {"tackle_pct": 0.35, "aerial_pct": 0.35, "duel_pct": 0.30},
         "FB": {"tackle_pct": 0.45, "aerial_pct": 0.15, "duel_pct": 0.40},
         "MID": {"tackle_pct": 0.40, "aerial_pct": 0.20, "duel_pct": 0.40}}
ON_BALL = {"CB": {"pass_pct": 0.35, "long_pct": 0.35, "prog_carries90": 0.30},
           "FB": {"cross_pct": 0.25, "key_passes90": 0.25, "prog_carries90": 0.30, "pass_pct": 0.20},
           "MID": {"pass_pct": 0.50, "prog_carries90": 0.50}}
# A position's spread can't be much tighter than its line's: defensive midfielders barely
# score, so four goals and eight assists read as +4 spreads (Burger) without this floor
LINE_FLOOR = 0.75
K_LEVEL = 5.0   # shrinkage for opposition and team level, in full games
ELO_PRIOR = 1500.0
Z_CAP = 4.0     # a component can lift a player at most four spreads above typical
REF_MINUTES = 900  # the yardstick is regulars: players with this many minutes in a season


GAME_PARTS = ("impact", "defence", "opposition", "team_level")


def team_games(team_elo: pd.DataFrame, hfa: float = EloParams().hfa,
               bins: int = 20) -> pd.DataFrame:
    """One row per club per game with goals against and the goals against Elo expected.
    Expected goals against comes from the data: the average conceded at each Elo gap."""
    t = team_elo.copy()
    gap = t["elo_pre"] - t["opp_elo_pre"] + np.where(t["is_home"], hfa, -hfa)
    t["gap"] = gap
    edges = np.unique(np.quantile(gap, np.linspace(0, 1, bins + 1)))
    which = np.clip(np.searchsorted(edges, gap, side="right") - 1, 0, len(edges) - 2)
    centres = pd.Series(gap).groupby(which).mean().to_numpy()
    means = pd.Series(t["goals_against"].to_numpy(dtype=float)).groupby(which).mean().to_numpy()
    t["exp_ga"] = np.interp(gap, centres, means)
    t["date"] = pd.to_datetime(t["date"]).astype("datetime64[ns]")
    return t[["game_id", "tm_club_id", "result", "expected", "goals_against", "exp_ga",
              "elo_pre", "opp_elo_pre"]]


def game_features(rows: pd.DataFrame, apps: pd.DataFrame, tg: pd.DataFrame,
                  recency: tuple = RECENCY) -> pd.DataFrame:
    """Impact, defence, opposition and team level over the three years before each as_of."""
    a = apps[["game_id", "player_id", "player_club_id", "date", "minutes_played"]].merge(
        tg.rename(columns={"tm_club_id": "player_club_id"}), on=["game_id", "player_club_id"],
        how="inner")
    a = a[a["minutes_played"].fillna(0) > 0]
    a["date"] = pd.to_datetime(a["date"]).astype("datetime64[ns]")
    a = a.sort_values(["player_id", "date"])
    cols = {"impact": (a["result"] - a["expected"]).to_numpy(),
            "defence": (a["exp_ga"] - a["goals_against"]).to_numpy(),
            "opposition": a["opp_elo_pre"].to_numpy(), "team_level": a["elo_pre"].to_numpy()}
    dates, mins = a["date"].to_numpy(), a["minutes_played"].to_numpy(dtype=float) / 90
    spans = {}
    pids = a["player_id"].to_numpy()
    if len(pids):
        cut = np.flatnonzero(np.r_[True, pids[1:] != pids[:-1], True])
        spans = {pids[s]: (s, e) for s, e in itertools.pairwise(cut)}
    year = np.timedelta64(365, "D")
    out = np.zeros((len(rows), 5))
    for i, (pid, as_of) in enumerate(zip(rows["player_id"], pd.to_datetime(rows["as_of"]))):
        s, e = spans.get(pid, (0, 0))
        t = np.datetime64(as_of, "ns")
        d = dates[s:e]
        lo, hi = np.searchsorted(d, t - YEARS * year), np.searchsorted(d, t)
        if hi <= lo:
            continue
        k = ((t - d[lo:hi]) // year).astype(int).clip(0, YEARS - 1)
        w = np.asarray(recency)[k] * mins[s + lo:s + hi]
        out[i, 0] = w.sum()
        for j, c in enumerate(GAME_PARTS, start=1):
            out[i, j] = (w * cols[c][s + lo:s + hi]).sum()
    n = out[:, 0]
    return pd.DataFrame({
        "games_w": n,
        "impact": out[:, 1] / (n + K_GAMES),
        "defence": out[:, 2] / (n + K_GAMES),
        "opposition": (out[:, 3] + K_LEVEL * ELO_PRIOR) / (n + K_LEVEL),
        "team_level": (out[:, 4] + K_LEVEL * ELO_PRIOR) / (n + K_LEVEL),
    }, index=rows.index)


def components(f: pd.DataFrame) -> pd.DataFrame:
    """Raw component values (higher is better) next to the game features. Parts without
    data are NaN and drop out of the score."""
    f = f.copy()
    line = f["group"].map(GROUP_LINE)
    g = line.map(lambda ln: OUTPUT_MIX[ln][0])
    a = line.map(lambda ln: OUTPUT_MIX[ln][1])
    f["output"] = g * f["g90"] + a * f["a90"]
    nan = pd.Series(np.nan, index=f.index)
    col = lambda c: f.get(c, nan)
    if "xg90" in f:
        # how much of his window has an xG feed, against all his weighted minutes
        mins = sum(RECENCY[k] * f[f"minutes_y{k}"] for k in range(YEARS)) if "minutes_y0" in f \
            else col("bsd_minutes_w")
        cover = (col("xg_minutes_w") / mins.where(mins > 0)).clip(0, 1).fillna(0)
        x_out = g * col("xg90") + a * col("xa90")
        blend = (XG_BLEND * cover).where(x_out.notna(), 0)
        f["output"] = (1 - blend) * f["output"] + blend * x_out.fillna(0)
    # carries only exist from 2026/27 (model.bsd_features): without them, his position's
    # typical number, so creation neither rewards nor punishes the gap in the feed
    prog = col("prog_carries90")
    prog = prog.fillna(prog.groupby(f["group"]).transform("median")).fillna(0.0)
    f["creation"] = col("key_passes90") + 3 * col("big_chances90") + 0.2 * prog
    f["defending"] = (col("padj_interceptions90") + 0.5 * col("padj_recoveries90")
                      + 0.5 * col("padj_tackles90"))
    kind = f["group"].map(lambda g: g if g in ("CB", "FB") else "MID")
    f["duels"] = _blend(f, kind, DUELS)
    f["on_ball"] = _blend(f, kind, ON_BALL)
    f["prevention"] = col("prevention90")
    f["errors"] = -col("errors90")
    f["goalkeeping"] = col("goals_prevented90").where(f["group"] == "GK")
    f["expert"] = col("expert_raw")
    f["minutes"] = 0.5 * f["share_best"] + 0.5 * f["share_1y"]
    return f


def _blend(f: pd.DataFrame, kind: pd.Series, mixes: dict) -> pd.Series:
    """A weighted average of stats in typical spreads, by position kind; stats he has no
    data for drop out and the rest share their weight. NaN when he has none of them."""
    out = pd.Series(np.nan, index=f.index)
    for k, mix in mixes.items():
        m = (kind == k).to_numpy()
        if not m.any():
            continue
        num, den = np.zeros(m.sum()), np.zeros(m.sum())
        for c, w in mix.items():
            if c not in f:
                continue
            v = f.loc[m, c].to_numpy(float) / SPREAD[c]
            ok = ~np.isnan(v)
            num += np.where(ok, w * np.nan_to_num(v), 0)
            den += np.where(ok, w, 0)
        out[m] = np.where(den > 0, num / np.where(den > 0, den, 1), np.nan)
    return out


def _pct(ref: np.ndarray, x: np.ndarray) -> np.ndarray:
    """Mid-rank percentile of x within the sorted reference."""
    if not len(ref):
        return np.full(len(x), 0.5)
    lo, hi = np.searchsorted(ref, x, side="left"), np.searchsorted(ref, x, side="right")
    return (lo + hi) / 2 / len(ref)


def _centre_scale(x: np.ndarray) -> tuple[float, float]:
    """Robust centre and spread (median and MAD), so a few outliers don't set the yardstick."""
    if not len(x):
        return 0.0, 1.0
    med = float(np.median(x))
    mad = float(np.median(np.abs(x - med))) * 1.4826
    if mad <= 0:
        mad = float(np.std(x)) or 1.0
    return med, mad


def _scores(f: pd.DataFrame, comp_ref: dict, weights: dict) -> pd.DataFrame:
    z = pd.DataFrame(index=f.index)
    for c in COMPONENTS:
        vals = np.full(len(f), np.nan)
        for grp in GROUPS:
            m = (f["group"] == grp).to_numpy()
            if m.any() and grp in comp_ref.get(c, {}) and c in f:
                med, mad = comp_ref[c][grp]
                cap = TEAM_Z_CAP if c in TEAM_SHARED else RARE_Z_CAP if c in RARE else Z_CAP
                vals[m] = np.clip((f.loc[m, c].to_numpy(float) - med) / mad, -cap, cap)
        z[f"z_{c}"] = vals
    line = f["group"].map(GROUP_LINE)
    own = [k for k in weights if k in GROUPS]  # groups with weights of their own
    score = np.zeros(len(f))
    for ln, w in weights.items():
        m = ((f["group"] == ln) if ln in GROUPS else ((line == ln) & ~f["group"].isin(own))).to_numpy()
        if not m.any():
            continue
        num, den = np.zeros(m.sum()), np.zeros(m.sum())
        for c, wc in w.items():
            if wc <= 0:
                continue
            zc = z.loc[m, f"z_{c}"].to_numpy()
            ok = ~np.isnan(zc)
            num += np.where(ok, wc * np.nan_to_num(zc), 0)
            den += np.where(ok, wc, 0)
        # a part with no data drops out and the others share its weight
        score[m] = np.divide(num, den, out=np.zeros(m.sum()), where=den > 0)
    z["score"] = score
    return z


def rate(f: pd.DataFrame, ref: dict | None = None,
         weights: dict | None = None) -> tuple[pd.DataFrame, dict]:
    """Adds z_<component>, score (continuous, feeds the value curve) and rating (0 to 100
    within position). ref holds the reference pool's distributions, reused later."""
    weights = weights or WEIGHTS
    f = components(f)
    if ref is None:
        pool = f[f["minutes_best"] >= REF_MINUTES]
        if len(pool) < 50:
            pool = f
        line = pool["group"].map(GROUP_LINE)
        comp_ref = {}
        for c in COMPONENTS:
            comp_ref[c] = {}
            vals = pool[c].to_numpy(float)
            for g in GROUPS:
                gx = vals[(pool["group"] == g).to_numpy()]
                gx = gx[~np.isnan(gx)]
                if len(gx) < 10:  # too few with this part to set a yardstick
                    continue
                lx = vals[(line == GROUP_LINE[g]).to_numpy()]
                med, mad = _centre_scale(gx)
                _, line_mad = _centre_scale(lx[~np.isnan(lx)])
                comp_ref[c][g] = (med, max(mad, LINE_FLOOR * line_mad))
        z = _scores(pool, comp_ref, weights)
        score_ref = {g: np.sort(z.loc[(pool["group"] == g).to_numpy(), "score"].to_numpy())
                     for g in GROUPS}
        ref = {"components": comp_ref, "score": score_ref, "weights": weights}
    z = _scores(f, ref["components"], ref["weights"])
    f = pd.concat([f, z], axis=1)
    rating = np.zeros(len(f))
    for g in GROUPS:
        m = (f["group"] == g).to_numpy()
        if m.any():
            rating[m] = 100 * _pct(ref["score"].get(g, np.array([])), f.loc[m, "score"].to_numpy())
    f["rating"] = rating.round(1)
    return f, ref
