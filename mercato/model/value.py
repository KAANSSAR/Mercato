"""Model v3: Mercato value from on-pitch performance.

    uv run python -m mercato.model.value --dry          # fit, check, print, write nothing
    uv run python -m mercato.model.value --dry --backtest
    uv run python -m mercato.model.value                # also save and write valuations

Three steps:

1. Rating (model.rating): how well he plays for his position, 0 to 100, stats only.
2. Projection (model.projection): his rating over every season he has left, from how
   ratings have actually moved with age since 2016, discounted into one index. Fees only
   tune how much an elite season counts and how much later years count. No club, league,
   Europe or buyer, so two players who play the same get the same value wherever they
   play. (v2.0 to v2.2 learned the age effect from fees instead, which over-priced youth
   and dropped players off a cliff after 26; method="curve" keeps that for comparison.)
   How much an elite season counts and how much later years count (two numbers for the
   whole market) are read from the market's prices for today's regulars: v2.6 showed this
   beats reading them from fees on every check (rank agreement 0.81 vs 0.77, backtest
   spread +24.7% vs +21.7%). prefs="fees" keeps the old way.
   age_curve=True adds the market's own age discount on top (age_market), one curve
   fitted on today's regulars. Off: tried as v3.2, it bent upwards past 33 (only the
   exceptional are still regulars at 34, so it learned old = valuable: Van Dijk €34m
   against €15m), barely moved elite 30 to 33-year-olds (Kane €107m to €97m against
   €60m) and lowered rank agreement 0.811 to 0.805. The market discounts elite older
   players more than average ones; one curve for all can't say that.
3. Euro scale: Transfermarkt's price list for each line (attack, midfield, defence,
   keepers), measured on regulars. Mercato ranks every player in his line; the defender
   Mercato ranks 20th gets what the 20th most valuable regular defender on Transfermarkt
   is worth, whoever that is. The order is entirely Mercato's. No player's own
   Transfermarkt value is ever an input to his Mercato value. (One list for everyone left
   keepers 26% under, since the fee curve and the market price keepers differently.)
   (v2.0 matched only the level and spread, two numbers. Fees exist only for players
   someone paid for, so the fee curve has a floor of a few million and bench players came
   out at 15x Transfermarkt; a straight line can't fix a bent curve.)

Checks: rank agreement with Transfermarkt, the typical gap (near zero by construction),
the share of regulars more than 50% away, and the backtest: when Mercato rated a player
above Transfermarkt a year ago, did his Transfermarkt value rise afterwards?
"""

import argparse
import json

import numpy as np
import pandas as pd
import xgboost as xgb
from scipy.stats import norm, spearmanr

from mercato.model.bsd_features import window_features
from mercato.model.features import GROUP_LINE, RECENCY, finish, raw_features
from mercato.model.fee_index import build_index, deflate, season_of
from mercato.model.leagues import apply_league_factors, league_factors
from mercato.model.projection import (
    HORIZON,
    ONE_SEASON,
    fit_paths,
    fit_preferences,
    log_index,
    project,
    season_terms,
    snapshot_rows,
)
from mercato.model.rating import (
    COMPONENTS,
    WEIGHTS_EXPERT,
    _pct,
    game_features,
    rate,
    team_games,
)
from mercato.model.train import (
    MODEL_DIR,
    Data,
    _player_info,
    age_decline,
    current_rows,
    load,
    mdape,
    report,
    residual_band,
    training_rows,
)
from mercato.sources.tm_datasets import TOP5

VERSION = "v3.7"
# saved each week, transfer last (the site's default): (weights, market terms)
VARIANTS = {"expert": ("expert", True), "performance": (None, False), "transfer": (None, True)}
CURVE_PARAMS = {"max_depth": 3, "learning_rate": 0.03, "min_child_weight": 20,
                "subsample": 0.8, "colsample_bytree": 1.0, "reg_lambda": 5.0,
                "tree_method": "hist"}
MONOTONE = {"score": 1, "age_over_peak": -1}
REGULAR_MINUTES = 1500  # best season, for the scale and the checks
MIN_TM = 1_000_000
LOW_MINUTES = 900       # fewer than this in his best season: rating too thin to trust
SCALE_Q = (0.10, 0.90)  # linear scale: spread measured between these quantiles
SCALES = ("rank_line", "rank", "linear", "level")
LINE_NAMES = ("ATT", "MID", "DEF", "GK")
# the market's own age discount (v3.2): knots of a piecewise-linear curve in age, fitted on
# today's regulars as one curve for everyone (never per player), on top of projected play
AGE_KNOTS = (23.0, 27.0, 30.0, 33.0)
AGE_RANGE = (18.0, 36.0)
AGE_CAP = 1.5  # at most a factor of e^1.5 (about 4.5x) either way
# transfer value (v3.3): what the market adds on top of how he plays, fitted on today's
# regulars as a handful of numbers for everyone: the league, the club's strength, Champions
# League football and the age band. Performance value leaves them out.
MARKET_AGE_EDGES = (0, 21, 24, 27, 29, 31, 33, 99)
MARKET_AGE_LABELS = ("21 and under", "22-24", "25-27", "28-29", "30-31", "32-33", "34+")
MARKET_AGE_REF = 2  # 25 to 27
MARKET_CAP = 2.0
# elite players past 30: the market discounts them more than the rest of their age
# (v3.3: the top 5% at 30 to 34 still came out 36% to 67% over), so the age bands from
# 30 also get a term scaled by how elite he is, 0 at rating 60 rising to 1 at 90
ELITE_FROM, ELITE_FULL = 60.0, 90.0
ELITE_AGE_BANDS = (4, 5, 6)  # 30-31, 32-33, 34+
MARKET_ROUNDS = 8  # refits against the euro prices actually produced (see refine_market)
MARKET_STEP = 0.8
# positions inside a line the market prices differently (full-backs against centre-backs
# share the defenders' price list; v3.4 had them 14% over and 9% under)
MARKET_GROUPS = ("W", "AM", "DM", "FB")


# ---------- features ----------

def _team_games(d: Data) -> pd.DataFrame:
    if getattr(d, "_tg", None) is None:
        d._tg = team_games(d.team_elo)
    return d._tg


def base_features(d: Data, rows: pd.DataFrame, gm: dict | None = None,
                  recency: tuple = RECENCY, raw: pd.DataFrame | None = None):
    """Per-90 output, shares and age (model.features) plus the game features.
    recency ONE_SEASON gives that season alone (the projection's targets)."""
    apps, games, elo = d.prepared()
    if raw is None:
        raw = raw_features(rows, apps, games, elo)
    f, gm = finish(raw, gm, recency)
    if tuple(recency) == ONE_SEASON:
        f["share_best"] = f["share_1y"]
    f = pd.concat([f, game_features(f, apps, _team_games(d), recency)], axis=1)
    if getattr(d, "bsd", None) is not None and len(d.bsd):
        b, gm["_bsd"] = window_features(f, d.bsd, gm.get("_bsd"), recency)
        f = pd.concat([f, b], axis=1)
    return f, gm


def design(f: pd.DataFrame) -> pd.DataFrame:
    """Rating score, age and line. Lines, not the eight groups: a handful of giant
    historical fees for attacking midfielders made every good one look like Wirtz."""
    X = f[["score", "age_under_peak", "age_over_peak"]].astype(float).copy()
    line = f["group"].map(GROUP_LINE)
    for ln in LINE_NAMES:
        X[f"pos_{ln}"] = (line == ln).astype(float)
    return X


def _constraints(columns) -> list[list[str]]:
    """Performance and age each work with position but not with each other, so age is a
    multiplier on what a player's performance is worth. Freely interacting, the fee data
    taught v2.1 that a young player with a high rating is worth Wirtz money (Hinshelwood
    €156m)."""
    pos = [c for c in columns if c.startswith("pos_")]
    return [["score", *pos], ["age_under_peak", "age_over_peak", *pos]]


def _curve(X, y, X_val=None, y_val=None, rounds=None,
           additive: bool = True) -> tuple[xgb.XGBRegressor, int]:
    extra = {"interaction_constraints": _constraints(list(X.columns))} if additive else {}
    m = xgb.XGBRegressor(objective="reg:quantileerror", quantile_alpha=0.5,
                         n_estimators=rounds or 3000,
                         monotone_constraints=tuple(MONOTONE.get(c, 0) for c in X.columns),
                         early_stopping_rounds=100 if X_val is not None else None,
                         **CURVE_PARAMS, **extra)
    if X_val is not None:
        m.fit(X, y, eval_set=[(X_val, y_val)], verbose=False)
        return m, int(m.best_iteration) + 1
    m.fit(X, y, verbose=False)
    return m, rounds


# ---------- fit ----------

def prepare(d: Data, pool_rows: pd.DataFrame, cutoff=None, min_test_moves: int = 200,
            projection: bool = True, league_factors_on: bool = True) -> dict:
    """Features for the pool being valued (also the rating's reference), for every paid
    move before the cutoff and, for the projection, for yearly snapshots of top-5
    regulars. Computed once, shared by variants."""
    cutoff_given = cutoff
    cutoff = pd.Timestamp(cutoff if cutoff is not None else pool_rows["as_of"].max())
    lf = {}
    if league_factors_on:
        apps = d.prepared()[0]
        lf = league_factors(apps, d.clubs, d.players, before_season=int(season_of(cutoff)))
        apply_league_factors(apps, lf)
    pool, gm = base_features(d, pool_rows)
    if cutoff_given is None and getattr(d, "expert", None) is not None and len(d.expert):
        # BSD's rating is today's only: it can describe today's pool but not a past one,
        # so a backtest never sees it (that would be looking ahead)
        pool["expert_raw"] = pool["player_id"].map(
            d.expert.drop_duplicates("player_id").set_index("player_id")["expert_raw"])
    rows = training_rows(d)
    rows = rows[rows["as_of"] < cutoff].reset_index(drop=True)
    index = build_index(rows[["season", "fee"]])
    counts = rows["season"].value_counts()
    test_season = int(max(s for s, n in counts.items() if n >= min_test_moves))
    rows["fee_adj"] = deflate(rows["fee"], rows["season"], index, test_season)
    rows["y"] = np.log(rows["fee_adj"])
    moves, _ = base_features(d, rows, gm)
    out = {"pool": pool, "moves": moves, "index": index, "test_season": test_season,
           "cutoff": cutoff, "league_factors": lf}
    if projection:
        snaps = snapshot_rows(d.apps, d.clubs, _player_info(d), cutoff)
        apps, games, elo = d.prepared()
        raw = raw_features(snaps, apps, games, elo)
        out["snap3"], _ = base_features(d, snaps, gm, raw=raw)
        out["snap1"], _ = base_features(d, snaps, gm, ONE_SEASON, raw=raw)
    return out


def _ols_x(li: np.ndarray, line: np.ndarray) -> np.ndarray:
    return np.column_stack([li] + [(line == ln).astype(float) for ln in LINE_NAMES])


def fit(prep: dict, weights: dict | None = None, scale: str = "rank_line",
        additive: bool = True, method: str = "projection", prefs: str = "market",
        age_curve: bool = False, market: bool = True, market_rounds: int = MARKET_ROUNDS,
        shrink: bool | str = "calibrated", verbose: bool = True,
        market_cap: float = MARKET_CAP) -> dict:
    """market: transfer value (the market's league, club, UCL and age terms on top);
    False: performance value. shrink (transfer value only): see value()."""
    """method projection (v2.3): projected performance over six years, discounted.
    method curve (v2.2): rating and age through a curve learned from fees."""
    assert scale in SCALES, scale
    pool, ref = rate(prep["pool"], None, weights)
    moves, _ = rate(prep["moves"], ref)
    ts = prep["test_season"]
    tr, va, te = (moves["season"] <= ts - 2), (moves["season"] == ts - 1), (moves["season"] == ts)
    y = moves["y"].to_numpy()
    actual = moves.loc[te, "fee_adj"].to_numpy()
    result = {"ref": ref, "scale_mode": scale, "method": method,
              "cap": float(moves["fee_adj"].max()), "weights": ref["weights"]}
    metrics = {"moves": len(moves), "test_season": ts}

    if method == "projection":
        s3, _ = rate(prep["snap3"], ref)
        s1, _ = rate(prep["snap1"], ref)
        snaps = pd.DataFrame({"player_id": s3["player_id"], "year": s3["year"],
                              "line": s3["group"].map(GROUP_LINE), "age": s3["age"],
                              "score3": s3["score"], "score1": s1["score"].to_numpy()})
        paths = fit_paths(snaps)
        P = project(moves, paths)
        line = moves["group"].map(GROUP_LINE).to_numpy()
        trva = (tr | va).to_numpy()
        if prefs == "market":
            # how much an elite season and later years count, read from the market's
            # prices for today's regulars (two numbers for everyone, never per player)
            reg = regulars(pool.assign(line=pool["group"].map(GROUP_LINE))).to_numpy()
            Pp = project(pool[reg], paths)
            beta, delta, repl, rho = fit_preferences(
                Pp, pool.loc[reg, "group"].map(GROUP_LINE).to_numpy(),
                np.log(pool.loc[reg, "tm_value"].to_numpy(float)))
        else:
            beta, delta, repl, rho = fit_preferences(P[trva], line[trva], y[trva])
        li = log_index(P, beta, delta, repl)
        X = _ols_x(li, line)
        c_tr = np.linalg.lstsq(X[tr], y[tr], rcond=None)[0]
        band = residual_band(y[va], X[va] @ c_tr)
        c_eval = np.linalg.lstsq(X[trva], y[trva], rcond=None)[0]
        log_te = X[te] @ c_eval
        coef = np.linalg.lstsq(X, y, rcond=None)[0]
        result |= {"paths": paths, "beta": beta, "delta": delta, "repl": repl, "ols": coef}
        regm = regulars(pool.assign(line=pool["group"].map(GROUP_LINE))).to_numpy()
        pr = pool[regm]
        lr = _ols_x(log_index(project(pr, paths), beta, delta, repl),
                    pr["group"].map(GROUP_LINE).to_numpy()) @ coef
        if market:
            result["market"] = market_terms(lr, pr, np.log(pr["tm_value"].to_numpy(float)))
            if result["market"]:
                result["market"]["cap"] = market_cap
            metrics["market"] = market_effects(result["market"])
        if age_curve:
            result["age_curve"] = age_market(lr, pr["group"].map(GROUP_LINE).to_numpy(),
                                             pr["age"].to_numpy(float),
                                             np.log(pr["tm_value"].to_numpy(float)))
            metrics["age_curve"] = {int(a): round(float(age_term([a], result["age_curve"])[0]), 2)
                                    for a in (20, 24, 27, 30, 32, 34, 36)}
        metrics |= {"snapshots": len(snaps), "beta": beta, "delta": delta, "repl": repl,
                    "prefs": prefs,
                    "prefs_rank_corr": round(rho, 3),
                    "fee_rank_corr_test": round(float(spearmanr(li[te], y[te])[0]), 3)}
    else:
        X = design(moves)
        m_tr, best = _curve(X[tr], y[tr], X[va], y[va], additive=additive)
        band = residual_band(y[va], m_tr.predict(X[va]))
        m_eval, _ = _curve(X[tr | va], y[tr | va], rounds=best, additive=additive)
        rule = age_decline(moves[tr | va])
        log_te = (m_eval.predict(X[te])
                  + rule[1] * np.clip(moves.loc[te, "age"] - rule[0], 0, None))
        model, _ = _curve(X, y, rounds=best, additive=additive)
        result |= {"model": model, "age_rule": age_decline(moves)}
        metrics["rounds"] = best

    result["band"] = band
    if result.get("market"):
        result["shrink"] = shrink
        refine_market(pool, result, market_rounds)
    # for reference only: v2 values players, it doesn't predict fees
    metrics |= {"fee_mdape_test": mdape(np.exp(log_te), actual),
                "naive_fee_mdape": mdape(np.full(len(actual), np.exp(np.median(y[tr | va]))),
                                         actual)}
    result["metrics"] = metrics
    result["values"] = value(pool, result)
    if verbose:
        print(json.dumps(metrics, indent=2, default=float))
    return result


def _age_basis(age) -> np.ndarray:
    a = np.clip(np.asarray(age, dtype=float), *AGE_RANGE)
    return np.column_stack([a - 27.0] + [np.maximum(a - k, 0.0) for k in AGE_KNOTS])


def age_market(log_raw: np.ndarray, line: np.ndarray, age: np.ndarray,
               log_tm: np.ndarray) -> dict | None:
    """How the market prices age beyond what the projection already sees, read from
    today's regulars: log TM ~ line + b * log raw + curve(age). The projection counts only
    the seasons a player has left, so it over-prices 30 to 33-year-olds who are still
    elite (buyers pay less for little resale and short contracts: Kane, Bruno Fernandes)
    and under-prices the rare elite 34 to 35-year-old, whose last seasons the market still
    pays for (Van Dijk, Courtois). Returned in log-raw units, so it shifts his place in
    his line's order. One curve for the whole market, five numbers."""
    ok = np.isfinite(log_raw) & np.isfinite(log_tm) & np.isfinite(age)
    if ok.sum() < 100:
        return None
    X = np.column_stack([(line[ok] == ln).astype(float) for ln in LINE_NAMES]
                        + [log_raw[ok], _age_basis(age[ok])])
    c = np.linalg.lstsq(X, log_tm[ok], rcond=None)[0]
    b = c[len(LINE_NAMES)]
    if b <= 0.05:  # the raw value barely orders the market: don't divide by it
        return None
    return {"coef": (c[len(LINE_NAMES) + 1:] / b).tolist()}


def age_term(age, curve: dict | None) -> np.ndarray:
    if not curve:
        return np.zeros(len(np.atleast_1d(age)))
    g = _age_basis(age) @ np.asarray(curve["coef"])
    g -= _age_basis([27.0]) @ np.asarray(curve["coef"])  # 27 is the reference: no shift
    return np.clip(g, -AGE_CAP, AGE_CAP)


def _market_basis(f: pd.DataFrame, spec: dict) -> np.ndarray:
    n = len(f)
    league = f["league"].to_numpy() if "league" in f else np.full(n, None)
    cols = [(league == lg).astype(float) for lg in spec["leagues"][1:]]
    elo = pd.to_numeric(f["club_elo"], errors="coerce").to_numpy(float) if "club_elo" in f \
        else np.full(n, np.nan)
    cols.append(np.nan_to_num(np.clip((elo - spec["elo_mu"]) / spec["elo_sd"], -3, 3)))
    ucl = pd.to_numeric(f["ucl_share_2y"], errors="coerce").fillna(0).to_numpy(float) \
        if "ucl_share_2y" in f else np.zeros(n)
    cols.append(np.clip(ucl, 0, 1))
    band = np.digitize(f["age"].to_numpy(float), MARKET_AGE_EDGES[1:-1], right=True)
    cols += [(band == b).astype(float) for b in range(len(MARKET_AGE_EDGES) - 1)
             if b != MARKET_AGE_REF]
    rating = pd.to_numeric(f["rating"], errors="coerce").to_numpy(float) if "rating" in f \
        else np.zeros(n)
    elite = np.clip((np.nan_to_num(rating) - ELITE_FROM) / (ELITE_FULL - ELITE_FROM), 0, 1)
    cols += [elite * (band == b) for b in ELITE_AGE_BANDS]
    group = f["group"].to_numpy() if "group" in f else np.full(n, None)
    cols += [(group == g).astype(float) for g in MARKET_GROUPS]
    return np.column_stack(cols)


def market_terms(log_raw: np.ndarray, f: pd.DataFrame, log_tm: np.ndarray) -> dict | None:
    """log TM ~ line + b * log raw + league + club strength + UCL + age band, on today's
    regulars; the context terms divided by b, so they move a player within his line's
    order the way the market would. v3.2's diagnostics: Mercato was 34% under the market
    for Premier League players, 46% over for the weakest third of clubs, 27% under for
    Champions League regulars, 39% under past 34, all with the others held fixed."""
    ok = np.isfinite(log_raw) & np.isfinite(log_tm)
    if ok.sum() < 200:
        return None
    g = f[ok]
    elo = pd.to_numeric(g["club_elo"], errors="coerce")
    spec = {"leagues": sorted(map(str, g["league"].dropna().unique())),
            "elo_mu": float(elo.mean()), "elo_sd": float(elo.std() or 1.0)}
    line = g["group"].map(GROUP_LINE).to_numpy()
    X = np.column_stack([(line == ln).astype(float) for ln in LINE_NAMES]
                        + [log_raw[ok], _market_basis(g, spec)])
    c = np.linalg.lstsq(X, log_tm[ok], rcond=None)[0]
    b = c[len(LINE_NAMES)]
    if b <= 0.05:
        return None
    spec["coef"] = (c[len(LINE_NAMES) + 1:] / b).tolist()
    spec["b"] = float(b)
    return spec


def refine_market(pool: pd.DataFrame, result: dict, rounds: int = MARKET_ROUNDS) -> None:
    """The terms are first fitted on a straight log scale, but prices come from each
    player's rank in his line, so part of each effect is lost on the way (v3.3 left the
    strongest clubs 17% over and 28 to 34-year-olds 10% to 18% under). Refit what's left
    against the euro prices the scale actually produces, a few rounds."""
    spec = result["market"]
    for _ in range(rounds):
        v = value(pool, {**result, "explain": False})
        reg = regulars(v).to_numpy()
        f = pool[reg]
        resid = np.log(v.loc[reg, "tm_value"].to_numpy(float) / v.loc[reg, "p50"].to_numpy(float))
        X = _market_basis(f, spec)
        line = f["group"].map(GROUP_LINE).to_numpy()
        X = np.column_stack([(line == ln).astype(float) for ln in LINE_NAMES] + [X])
        step = np.linalg.lstsq(X, resid, rcond=None)[0][len(LINE_NAMES):]
        # euros to raw units at the market's slope, and not quite a full step a round:
        # the rank scale moves everyone when anyone moves
        spec["coef"] = (np.asarray(spec["coef"]) + MARKET_STEP * step / spec["b"]).tolist()


def market_term(f: pd.DataFrame, spec: dict | None) -> np.ndarray:
    if not spec:
        return np.zeros(len(f))
    cap = spec.get("cap", MARKET_CAP)
    return np.clip(_market_basis(f, spec) @ np.asarray(spec["coef"]), -cap, cap)


def market_effects(spec: dict | None) -> dict:
    """The fitted terms in words, in euros-ish (the effect on value at a typical slope)."""
    if not spec:
        return {}
    c, b = np.asarray(spec["coef"]), spec["b"]
    names = ([f"league {lg}" for lg in spec["leagues"][1:]] + ["club strength +1 sd", "UCL every game"]
             + [f"age {a}" for i, a in enumerate(MARKET_AGE_LABELS) if i != MARKET_AGE_REF]
             + [f"elite extra at {MARKET_AGE_LABELS[b]}" for b in ELITE_AGE_BANDS]
             + [f"position {g}" for g in MARKET_GROUPS])
    return {n: f"{np.exp(x * b) - 1:+.0%}" for n, x in zip(names, c)}


def raw_value(f: pd.DataFrame, result: dict) -> tuple[np.ndarray, np.ndarray | None]:
    """Log raw value before the euro scale, and the projected path (projection only)."""
    if result["method"] == "projection":
        P = project(f, result["paths"])
        li = log_index(P, result["beta"], result["delta"], result.get("repl"))
        raw = _ols_x(li, f["group"].map(GROUP_LINE).to_numpy()) @ result["ols"]
        raw = raw + age_term(f["age"].to_numpy(float), result.get("age_curve"))
        return raw + market_term(f, result.get("market")), P
    support, slope = result["age_rule"]
    return (result["model"].predict(design(f))
            + slope * np.clip(f["age"].to_numpy(float) - support, 0, None)), None


def regulars(v: pd.DataFrame) -> pd.Series:
    return ((v["minutes_best"] >= REGULAR_MINUTES) & (v["tm_value"] >= MIN_TM)
            & v["tm_value"].notna())


def value(pool: pd.DataFrame, result: dict) -> pd.DataFrame:
    """Raw value, then the euro scale."""
    log_raw, P = raw_value(pool, result)
    v = pool[["player_id", "group", "age", "minutes_best", "minutes_1y", "tm_value", "rating",
              "score"] + [f"z_{c}" for c in COMPONENTS]].copy()
    v["line"] = v["group"].map(GROUP_LINE)
    spec = result.get("market")
    v["market_capped"] = (np.abs(market_term(pool, spec)) >= spec.get("cap", MARKET_CAP) - 1e-9) \
        if spec else False
    v["club_elo"] = pd.to_numeric(pool["club_elo"], errors="coerce") if "club_elo" in pool else np.nan
    reg = regulars(v).to_numpy()
    mode = result["scale_mode"]
    lo, hi = result["band"]
    logs = np.zeros((len(v), 3))
    slope = np.ones(len(v))
    parts = ([(v["line"] == ln).to_numpy() for ln in LINE_NAMES] if mode == "rank_line"
             else [np.ones(len(v), dtype=bool)])
    scales = []  # (part, raw -> log euro, log euro -> shrunk log euro or None): for the breakdown
    for m in parts:
        r = reg & m
        if r.sum() < 20:  # too few regulars in this line: use the whole market
            r = reg
        to_eur = euro_scale(log_raw[r], np.log(v.loc[r, "tm_value"].to_numpy(float)),
                            "rank" if mode == "rank_line" else mode)
        scales.append([m, to_eur, None])
        x = log_raw[m]
        logs[m] = np.column_stack([to_eur(x + lo), to_eur(x), to_eur(x + hi)])
        # local slope of the scale at each player, so the drivers are in euros
        slope[m] = (to_eur(x + 0.05) - to_eur(x - 0.05)) / 0.1
    if result.get("shrink"):
        # transfer value is a best guess at a price: the player Mercato ranks first in his
        # line isn't, on average, the most expensive (no ranking agrees perfectly), so pull
        # each line towards its middle by how well Mercato's order matches the market's.
        # Without it the top 5% came out 21% over and the bottom half 22% under (v3.5)
        for k, m in enumerate(parts):
            r = reg & m
            if r.sum() < 20:
                continue
            y = np.log(v.loc[r, "tm_value"].to_numpy(float))
            if result["shrink"] == "calibrated":
                cal = calibration(logs[r, 1], y)
            else:
                rho = float(np.clip(np.corrcoef(logs[r, 1], y)[0, 1], 0.3, 1.0))
                mid = float(np.median(y))
                cal = (lambda x, mid=mid, rho=rho: mid + rho * (np.asarray(x) - mid))
            width = logs[m, 2] - logs[m, 0]
            centre = cal(logs[m, 1])
            # the likely range keeps its width around the new centre, scaled like the centre
            slope = np.clip((cal(logs[m, 1] + 0.05) - cal(logs[m, 1] - 0.05)) / 0.1, 0.3, 1.0)
            lo_share = (logs[m, 1] - logs[m, 0]) / np.where(width > 0, width, 1)
            logs[m, 0] = centre - slope * width * lo_share
            logs[m, 2] = centre + slope * width * (1 - lo_share)
            logs[m, 1] = centre
            scales[k][2] = cal
    v["p10"], v["p50"], v["p90"] = np.exp(logs[:, 0]), np.exp(logs[:, 1]), np.exp(logs[:, 2])
    cap = result["cap"]
    v["capped"] = v["p50"] > cap
    v[["p10", "p50", "p90"]] = v[["p10", "p50", "p90"]].clip(upper=cap)
    v["low_confidence"] = v["capped"] | (v["minutes_best"] < LOW_MINUTES)
    v["gap"] = v["p50"] / v["tm_value"] - 1
    # parts with no data for him are left out rather than shown as average, and so are
    # parts the rating doesn't use (BSD's expert rating outside the expert variant)
    used = {c for w in result["weights"].values() for c, x in w.items() if x > 0}
    v["components"] = [{c: round(float(norm.cdf(r[f"z_{c}"]) * 100), 1) for c in COMPONENTS
                        if c in used and not np.isnan(r[f"z_{c}"])} for _, r in v.iterrows()]
    if P is None:
        v["drivers"] = drivers(result["model"], design(pool), v["p50"], slope)
    else:
        # now vs later: the share of the value index from this season's level
        terms = season_terms(P, result["beta"], result["delta"], result.get("repl"))
        total = terms.sum(axis=1)
        # players already past the last counted age have no seasons left: all current level
        now = np.divide(terms[:, 0], total, out=np.ones(len(total)), where=total > 0)
        v["drivers"] = [{"current_level": float(round(p * n, -4)),
                         "projected_years": float(round(p * (1 - n), -4))}
                        for p, n in zip(v["p50"], now)]
        ref = result["ref"]["score"]
        groups = v["group"].to_numpy()
        proj = np.full(P.shape, np.nan)
        for g in set(groups):
            m = groups == g
            proj[m] = 100 * _pct(ref.get(g, np.array([])),
                                 np.nan_to_num(P[m]).ravel()).reshape(P[m].shape)
        proj[np.isnan(P)] = np.nan
        for comp, row in zip(v["components"], proj):
            comp["projected_rating"] = [None if np.isnan(x) else round(float(x), 1)
                                        for x in row[1:HORIZON + 1]]
        has = ~np.isnan(proj).all(axis=1)
        v["projected_peak"] = np.nan
        v.loc[has, "projected_peak"] = np.nanmax(proj[has, :HORIZON + 1], axis=1)
        if result.get("explain", True):
            v["breakdown"] = breakdown(pool, result, v, log_raw, scales, reg)
            v["inputs"] = inputs(pool, reg)
    return v


# ---------- explaining a value ----------

BREAKDOWN_AGE = 27.0
# per 90 or success rates behind each rating part, shown on the player page with where he
# ranks among regulars in his position
INPUT_STATS = ["g90", "a90", "xg90", "xa90", "key_passes90", "big_chances90", "prog_carries90",
               "tackle_pct", "aerial_pct", "duel_pct", "pass_pct", "long_pct", "cross_pct",
               "padj_interceptions90", "padj_recoveries90", "padj_tackles90", "prevention90",
               "errors90", "goals_prevented90", "share_1y", "share_best"]


def _market_groups(spec: dict) -> dict[str, list[int]]:
    """Columns of _market_basis by the step they explain."""
    nl = len(spec["leagues"]) - 1
    nb = len(MARKET_AGE_EDGES) - 2
    ne, ng = len(ELITE_AGE_BANDS), len(MARKET_GROUPS)
    return {"league": list(range(nl)), "club": [nl], "ucl": [nl + 1],
            "age_market": list(range(nl + 2, nl + 2 + nb + ne)),
            "position": list(range(nl + 2 + nb + ne, nl + 2 + nb + ne + ng))}


def breakdown(pool: pd.DataFrame, result: dict, v: pd.DataFrame, log_raw: np.ndarray,
              scales: list, reg: np.ndarray) -> list[dict]:
    """How each value is reached, in euros, from the model's own numbers: a typical regular
    in his position at 27, then how he plays, his age and seasons left, then (transfer value)
    the market's league, club, Champions League, age and position terms, then the pull
    towards the middle and the cap. Each step is taken on his line's own price list, so
    the steps add up to his value exactly."""
    spec = result.get("market")
    mterm = market_term(pool, spec)
    perf = log_raw - mterm  # how he plays, at his age (and the age curve, if on)
    perf27, _ = raw_value(pool.assign(age=BREAKDOWN_AGE),
                          {**result, "market": None, "age_curve": None})
    groups = {}
    if spec:
        X = _market_basis(pool, spec)
        c = np.asarray(spec["coef"])
        groups = {g: X[:, idx] @ c[idx] for g, idx in _market_groups(spec).items()}
        # the limit on the market terms together: its own step, so it isn't mistaken for
        # what the market pays for his position (v3.5 showed Rice -€50m "position")
        groups["market_cap"] = mterm - sum(groups.values())
    out = [None] * len(v)
    for m, to_eur, shr in scales:
        r = reg & m
        if not r.any():
            continue
        med = {g: float(np.median(x[r])) for g, x in groups.items()}
        base = float(np.median(perf27[r])) + sum(med.values())
        idx = np.flatnonzero(m)
        cum = np.full(len(idx), base)
        levels = [np.exp(to_eur(cum))]
        names = []
        cum = perf27[idx] + sum(med.values())
        levels.append(np.exp(to_eur(cum)))
        names.append("play")
        cum = perf[idx] + sum(med.values())
        levels.append(np.exp(to_eur(cum)))
        names.append("age")
        for g, x in groups.items():
            cum = cum + x[idx] - med[g]
            levels.append(np.exp(to_eur(cum)))
            names.append(g)
        L = np.column_stack(levels)
        unshrunk = L[:, -1]
        for j, i in enumerate(idx):
            steps = [[n, round(float(L[j, k + 1] - L[j, k]), -5) + 0.0]
                     for k, n in enumerate(names)]
            p50 = float(v["p50"].iloc[i])
            if shr is not None:
                shrunk = float(np.exp(shr(np.log(unshrunk[j]))))
                steps.append(["middle", round(shrunk - float(unshrunk[j]), -5)])
            else:
                shrunk = float(unshrunk[j])
            if p50 < shrunk - 1:
                steps.append(["cap", round(p50 - shrunk, -5)])
            out[i] = {"start": round(float(L[j, 0]), -5), "age_ref": BREAKDOWN_AGE,
                      "steps": steps, "end": round(p50, -5)}
    return out


CAL_BINS = 20  # Mercato-rank bins for the calibrated pull towards the middle
CAL_MIN_PER_BIN = 25  # fewer bins for a small line, so each median means something


def _pava(y: np.ndarray, w: np.ndarray) -> np.ndarray:
    """Weighted least-squares fit of y that never falls (pool adjacent violators)."""
    vals, wts, sizes = [], [], []
    for v, x in zip(y, w):
        vals.append(float(v))
        wts.append(float(x))
        sizes.append(1)
        while len(vals) > 1 and vals[-2] > vals[-1]:
            v2, w2, s2 = vals.pop(), wts.pop(), sizes.pop()
            vals[-1] = (vals[-1] * wts[-1] + v2 * w2) / (wts[-1] + w2)
            wts[-1] += w2
            sizes[-1] += s2
    return np.repeat(vals, sizes)


def calibration(x: np.ndarray, y: np.ndarray, bins: int = CAL_BINS):
    """What the market actually pays for the players Mercato puts at each level of a line:
    regulars in CAL_BINS bins by Mercato's (unshrunk) log value, the median log Transfermarkt
    value in each, kept rising, joined by straight lines. The straight pull (v3.5) uses one
    agreement number for the whole line, but Mercato and the market agree best about the
    stars (everyone knows Haaland is elite), so it pulled the top hardest of all: Haaland
    €107m and Yamal €151m against €200m. Beyond the first and last bins it continues at the
    straight pull's slope."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    ok = np.isfinite(x) & np.isfinite(y)
    x, y = x[ok], y[ok]
    rho = float(np.clip(np.corrcoef(x, y)[0, 1], 0.3, 1.0))
    bins = int(max(3, min(bins, len(x) // CAL_MIN_PER_BIN)))
    edges = np.unique(np.quantile(x, np.linspace(0, 1, bins + 1)))
    idx = np.clip(np.searchsorted(edges, x, side="right") - 1, 0, len(edges) - 2)
    keep = [b for b in range(len(edges) - 1) if (idx == b).any()]
    cx = np.array([np.median(x[idx == b]) for b in keep])
    cy = np.array([np.median(y[idx == b]) for b in keep])
    n = np.array([(idx == b).sum() for b in keep], float)
    # kept rising by pooling neighbours that fall (pool adjacent violators), not by carrying
    # the highest so far forward, which drifts upwards wherever the bins are noisy
    cy = _pava(cy, n)

    def cal(v):
        v = np.asarray(v, float)
        out = np.interp(v, cx, cy)
        out = np.where(v < cx[0], cy[0] + rho * (v - cx[0]), out)
        return np.where(v > cx[-1], cy[-1] + rho * (v - cx[-1]), out)
    return cal


def inputs(pool: pd.DataFrame, reg: np.ndarray) -> list[dict]:
    """The numbers behind each rating part, with his percentile among regulars in his
    position: {stat: [value, percentile]}."""
    groups = pool["group"].to_numpy()
    out = [{} for _ in range(len(pool))]
    for st in INPUT_STATS:
        if st not in pool:
            continue
        x = pd.to_numeric(pool[st], errors="coerce").to_numpy(float)
        pct = np.full(len(x), np.nan)
        for g in set(groups):
            m = groups == g
            ref = np.sort(x[m & reg & np.isfinite(x)])
            if len(ref) >= 10:
                # ties share the middle of their run (every keeper's 0 goals: 50th, not 100th)
                lo_ = np.searchsorted(ref, x[m], side="left")
                hi_ = np.searchsorted(ref, x[m], side="right")
                pct[m] = 100 * (lo_ + hi_) / 2 / len(ref)
        for i in np.flatnonzero(np.isfinite(x) & np.isfinite(pct)):
            out[i][st] = [round(float(x[i]), 3), round(pct[i])]
    return out


def euro_scale(log_raw_reg: np.ndarray, log_tm_reg: np.ndarray, mode: str):
    """Map the curve's raw log values onto euros, using regulars on both sides.
    rank: quantile mapping (Mercato's order, Transfermarkt's price list).
    linear: match level and spread. level: match the median only."""
    if len(log_raw_reg) < 20:
        return lambda x: np.asarray(x, dtype=float)
    if mode == "rank":
        qs = np.linspace(0, 1, 201)
        xs, ys = np.quantile(log_raw_reg, qs), np.quantile(log_tm_reg, qs)
        xs = xs + np.arange(len(xs)) * 1e-9  # strictly increasing for interp
        return lambda x: np.interp(np.asarray(x, dtype=float), xs, ys)
    b = 1.0
    if mode == "linear":
        b = float(np.diff(np.quantile(log_tm_reg, SCALE_Q))[0]
                  / np.diff(np.quantile(log_raw_reg, SCALE_Q))[0])
    a = float(np.median(log_tm_reg) - b * np.median(log_raw_reg))
    return lambda x: a + b * np.asarray(x, dtype=float)


def drivers(model, X: pd.DataFrame, p50: pd.Series, slope) -> list[dict]:
    """TreeSHAP in log space, through the euro scale: performance, age, position."""
    c = (model.get_booster().predict(xgb.DMatrix(X), pred_contribs=True)[:, :-1]
         * np.asarray(slope, dtype=float)[:, None])
    c = pd.DataFrame(c, columns=X.columns, index=X.index)
    parts = pd.DataFrame({"performance": c["score"],
                          "age": c["age_under_peak"] + c["age_over_peak"],
                          "position": c[[x for x in X.columns if x.startswith("pos_")]].sum(axis=1)})
    eur = (p50.to_numpy()[:, None] * (1 - np.exp(-parts.to_numpy())))
    return [{k: float(round(x, -4)) for k, x in zip(parts.columns, row)} for row in eur]


# ---------- checks ----------

def check(v: pd.DataFrame, names: dict | None = None, show: int = 8) -> dict:
    """How Mercato sits against Transfermarkt on regulars (not a target, a sanity check)."""
    r = v[regulars(v) & ~v["low_confidence"]].copy()
    ratio = r["p50"] / r["tm_value"]
    far = (ratio > 1.5) | (ratio < 0.5)
    out = {"regulars": len(r),
           "rank_agreement": round(float(spearmanr(r["p50"], r["tm_value"])[0]), 3),
           "median_gap": f"{ratio.median() - 1:+.0%}",
           "beyond_50pct": f"{far.mean():.0%}",
           # the one number to judge transfer value by: how far off a typical regular is
           "typical_miss": f"{np.exp(np.median(np.abs(np.log(ratio)))) - 1:.0%}",
           "by_line": {}}
    for ln in ("ATT", "MID", "DEF", "GK"):
        m = r["line"] == ln
        if m.sum() >= 10:
            out["by_line"][ln] = {
                "rank_agreement": round(float(spearmanr(r.loc[m, "p50"], r.loc[m, "tm_value"])[0]), 3),
                "median_gap": f"{ratio[m].median() - 1:+.0%}", "beyond_50pct": f"{far[m].mean():.0%}"}
    if names is not None:
        r["name"] = r["player_id"].map(names)
        r["ratio"] = ratio
        out["far_above_tm"] = [f"{x.name} €{x.p50 / 1e6:.0f}m vs €{x.tm_value / 1e6:.0f}m"
                               for x in r[far].sort_values("ratio", ascending=False)
                               .head(show).itertuples()]
        out["far_below_tm"] = [f"{x.name} €{x.p50 / 1e6:.0f}m vs €{x.tm_value / 1e6:.0f}m"
                               for x in r[far].sort_values("ratio").head(show).itertuples()]
    return out


def _last_value(val: pd.DataFrame, lo, hi) -> pd.DataFrame:
    s = val[(val["date"] > lo) & (val["date"] <= hi)]
    return s.sort_values("date").groupby("player_id").tail(1)


def backtest_rows(d: Data, horizon_days: int = 365, t0=None):
    """Players at a top-5 club on t0 (default: a year before the newest valuations), with
    their Transfermarkt value then (tm_value) and about a year later (tm_later)."""
    val = d.valuations.copy()
    val["date"] = pd.to_datetime(val["date"])
    if t0 is None:
        end = val["date"].max()
        t0 = end - pd.Timedelta(days=horizon_days)
    else:
        t0 = pd.Timestamp(t0)
        end = min(val["date"].max(), t0 + pd.Timedelta(days=horizon_days + 90))
    then = _last_value(val, t0 - pd.Timedelta(days=200), t0)
    later = _last_value(val, t0 + pd.Timedelta(days=90), end)
    club_col = "current_club_id" if "current_club_id" in then else None
    league = dict(zip(d.clubs["club_id"], d.clubs["domestic_competition_id"]))
    clubs = (then[club_col] if club_col else
             then["player_id"].map(dict(zip(d.players["player_id"], d.players["current_club_id"]))))
    rows = pd.DataFrame({"player_id": then["player_id"].astype(int).to_numpy(), "as_of": t0,
                         "club_id": clubs.to_numpy(),
                         "tm_value": pd.to_numeric(then["market_value_in_eur"],
                                                   errors="coerce").to_numpy()})
    rows["league"] = rows["club_id"].map(league).fillna("other")
    rows = rows[rows["league"].isin(TOP5)]
    rows = rows.merge(_player_info(d), on="player_id", how="inner")
    rows = rows.dropna(subset=["birth", "group"]).reset_index(drop=True)
    later = later.set_index("player_id")["market_value_in_eur"]
    return rows, later, t0


def backtest(d: Data, weights: dict | None = None, scale: str = "rank_line",
             additive: bool = True, method: str = "projection", prefs: str = "market",
             horizon_days: int = 365, min_test_moves: int = 200,
             names: dict | None = None, prep: dict | None = None, age_curve: bool = False,
             market: bool = True) -> dict:
    """Value everyone as of a year ago with only what was known then (fees before then,
    stats before then, Transfermarkt's scale then), and see how Transfermarkt moved.
    Both the gap and the move are compared within the same line and age band, since young
    players rise anyway and that isn't skill."""
    rows, later, t0 = backtest_rows(d, horizon_days)
    prep = prep or prepare(d, rows, t0, min_test_moves)
    v = fit(prep, weights, scale, additive, method, prefs, age_curve, market,
            verbose=False)["values"]
    v["tm_later"] = v["player_id"].map(later)
    v = v[regulars(v) & ~v["low_confidence"] & (v["tm_later"] > 0)].copy()
    v["gap0"] = np.log(v["p50"] / v["tm_value"])
    v["move"] = np.log(v["tm_later"] / v["tm_value"])
    band = (v["age"] // 2 * 2).clip(18, 34)
    for c in ("gap0", "move"):
        v[f"{c}_r"] = v[c] - v.groupby([v["line"], band])[c].transform("mean")
    v["q"] = pd.qcut(v["gap0_r"].rank(method="first"), 5, labels=False)
    by_q = v.groupby("q")["move_r"].mean()
    top = v[v["q"] == 4]
    out = {"as_of": str(t0.date()), "players": len(v),
           "rank_corr_gap_vs_move": round(float(spearmanr(v["gap0_r"], v["move_r"])[0]), 3),
           "move_by_gap_quintile": [f"{np.exp(x) - 1:+.1%}" for x in by_q],
           "top_quintile_beat_peers": f"{(top['move_r'] > 0).mean():.0%}",
           "top_minus_bottom": f"{np.exp(by_q.iloc[-1] - by_q.iloc[0]) - 1:+.1%}"}
    # each line on its own: a change for defenders shows up here, not in the total, which
    # attackers and midfielders dominate. ± is one standard error (about 1/sqrt(n)): two
    # versions closer than that are a tie
    out["by_line"] = {
        ln: f"{spearmanr(p['gap0_r'], p['move_r'])[0]:.3f} ±{1 / np.sqrt(len(p)):.3f} (n={len(p)})"
        for ln in LINE_NAMES if len(p := v[v["line"] == ln]) >= 30}
    if names is not None:
        pick = top[top["tm_value"] >= 5e6].sort_values("gap0_r", ascending=False).head(10)
        out["most_undervalued_then"] = [
            f"{names.get(x.player_id, x.player_id)}: Mercato €{x.p50 / 1e6:.0f}m, TM "
            f"€{x.tm_value / 1e6:.0f}m then, €{x.tm_later / 1e6:.0f}m now"
            for x in pick.itertuples()]
    return out


# ---------- save ----------

# His contract end: BSD's player profile (refreshed weekly) where it has one, else
# Transfermarkt's dataset, unless he has moved since that dataset, when its date is his old
# club's contract (Rodri's City deal to 2027 after he signed at Barcelona to 2030) and the
# contract counts as unknown.
CONTRACT_SQL = """
    select p.mercato_id,
           coalesce(f.contract_until,
                    case when not exists (select 1 from club_moves cm
                                          where cm.mercato_id = p.mercato_id
                                            and cm.detected_on > coalesce(t.as_of, '1900-01-01'))
                         then p.contract_until end) as contract_until,
           p.club_id
    from players p
    left join lateral (select contract_until from bsd_player_profile b
                       where b.mercato_id = p.mercato_id and b.contract_until is not null
                       order by b.fetched_at desc limit 1) f on true
    left join lateral (select as_of from tm_values tv where tv.mercato_id = p.mercato_id
                       order by as_of desc limit 1) t on true
    where p.mercato_id = any(%s)"""


def with_deal_terms(cur, values: pd.DataFrame) -> pd.DataFrame:
    """Transfer value only: his contract and a seller under pressure (model.deal)."""
    from mercato.model import deal

    cur.execute(CONTRACT_SQL, (values["mercato_id"].astype(int).tolist(),))
    info = pd.DataFrame(cur.fetchall(), columns=["mercato_id", "contract_until", "club_id"])
    cur.execute("select league, season, home_club_id, away_club_id, home_goals, away_goals "
                "from bsd_events where season >= extract(year from now())::int - 1")
    events = pd.DataFrame(cur.fetchall(), columns=["league", "season", "home_club_id",
                                                   "away_club_id", "home_goals", "away_goals"])
    out = deal.apply(values, info, deal.pressured_clubs(events), pd.Timestamp.now().normalize(),
                     regulars(values).to_numpy())
    print(f"deal terms: typical contract {out.attrs['contract_ref_days']:.0f} days left, "
          f"{(out['seller_factor'] < 1).sum()} players at clubs under pressure")
    return out


def save(result: dict, values: pd.DataFrame, variant: str = "pure") -> dict:
    from psycopg.types.json import Jsonb

    from mercato.db import connect

    out = MODEL_DIR / (VERSION if variant == "pure" else f"{VERSION}-{variant}")
    out.mkdir(parents=True, exist_ok=True)
    ref = result["ref"]
    if result["method"] == "curve":
        result["model"].save_model(out / "curve.json")
        method = {"age_rule": result["age_rule"]}
    else:
        method = {"beta": result["beta"], "delta": result["delta"], "repl": result["repl"],
                  "ols": list(map(float, result["ols"])),
                  "paths": {ln: {k: list(map(float, c)) for k, c in by.items()}
                            for ln, by in result["paths"]["coefs"].items()},
                  "dropout": result["paths"]["dropout"], "age_curve": result.get("age_curve"),
                  "market": result.get("market")}
    (out / "meta.json").write_text(json.dumps({
        "method": result["method"], **method,
        "weights": ref["weights"], "band": result["band"],
        "scale": result["scale_mode"], "cap": result["cap"], "metrics": result["metrics"],
        "reference": {"components": {c: {g: list(map(float, a)) for g, a in by.items()}
                                     for c, by in ref["components"].items()},
                      "score": {g: list(map(float, a)) for g, a in ref["score"].items()}},
    }, indent=2, default=str))

    with connect() as conn, conn.cursor() as cur:
        cur.execute("insert into model_runs (version, test_mdape, variant) values (%s, %s, %s) "
                    "returning id", (VERSION, result["metrics"]["fee_mdape_test"], variant))
        run_id = cur.fetchone()[0]
        cur.execute("select tm_player_id, mercato_id from id_map where tm_player_id is not null")
        mid = dict(cur.fetchall())
        values = values[values["player_id"].astype(int).isin(mid)].reset_index(drop=True)
        values["mercato_id"] = values["player_id"].astype(int).map(mid)
        if variant == "transfer":
            values = with_deal_terms(cur, values)
        has_b = "breakdown" in values
        rows = [(run_id, int(r.mercato_id), float(r.p10), float(r.p50), float(r.p90),
                 Jsonb(r.drivers), bool(r.capped), bool(r.low_confidence), float(r.rating),
                 Jsonb(r.components),
                 Jsonb(r.breakdown) if has_b and r.breakdown else None,
                 Jsonb(r.inputs) if has_b and r.inputs else None)
                for r in values.itertuples()]
        with conn.pipeline():
            cur.executemany("insert into valuations (model_run_id, mercato_id, p10_eur, p50_eur, "
                            "p90_eur, shap, capped, low_confidence, rating, components, "
                            "breakdown, inputs) values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, "
                            "%s, %s)", rows)
        # older runs keep their values (the history charts) but not the detail, which only
        # the latest run of each variant shows: the free database is 500 MB
        cur.execute("""update valuations set components = '{}', shap = '{}', breakdown = null,
                       inputs = null
                       where model_run_id in (select id from model_runs where variant = %s
                                              and id < %s)
                         and (breakdown is not null or components <> '{}')""", (variant, run_id))
        conn.commit()
    return {"model_run_id": run_id, "valuations": len(rows), "saved_to": str(out)}


WATCH = ("Rodri", "Aurélien Tchouaméni", "Vitinha", "Declan Rice", "Martín Zubimendi",
         "Moisés Caicedo", "João Neves", "Pedri", "Jude Bellingham", "Florian Wirtz",
         "Lamine Yamal", "Erling Haaland", "Kylian Mbappé", "William Saliba")
# v3.6 kept the holding-midfielder weights and the limit of 2: a limit of 3 only reshuffled
# the top of each line (Rice +€35m, Haaland +€32m, Pedri -€34m, Yamal -€18m) with the checks
# unchanged and players at the strongest clubs +2% to +8% over
# v3.7 took the calibrated pull (model check, Dec 2026): typical miss 37% to 34%, Mercato's
# top 5% -9% to +5% against Transfermarkt (Haaland €104m to €115m, Pedri €114m to €142m),
# at the cost of 26% to 28% of regulars more than 50% away. No pull at all: 41% typical miss
COMPARE = {  # name: (weights, market cap, pull towards the middle)
    "now (v3.7)": (None, MARKET_CAP, "calibrated"),
    "v3.6 straight pull": (None, MARKET_CAP, True),
}


def compare_runs(d: Data, prep: dict, names: dict) -> None:
    """Transfer value under each COMPARE setting: the checks, how the holding midfielders
    and players at the strongest clubs sit against Transfermarkt, and the WATCH list."""
    rows, table = {}, {}
    for label, (weights, cap, pull) in COMPARE.items():
        print(f"\n=== compare: {label} ===", flush=True)
        v = fit(prep, weights=weights, market=True, market_cap=cap, shrink=pull,
                verbose=False)["values"]
        c = check(v, names)
        r = v[regulars(v) & ~v["low_confidence"]]
        ratio = r["p50"] / r["tm_value"]
        top = r["club_elo"] >= r["club_elo"].quantile(0.9)
        def gap(m, ratio=ratio):
            return f"{ratio[m].median() - 1:+.0%} (n={int(m.sum())})"
        rows[label] = {"rank_agreement": c["rank_agreement"], "typical_miss": c["typical_miss"],
                       "beyond_50pct": c["beyond_50pct"], "MID": c["by_line"].get("MID"),
                       "DM gap": gap(r["group"] == "DM"), "CM gap": gap(r["group"] == "CM"),
                       "strongest 10% of clubs gap": gap(top),
                       # judge the top both ways: picked by Transfermarkt's price, any
                       # honest estimate comes out under (picking on the other's error)
                       "top 5% by Transfermarkt gap": gap(r["tm_value"] >= r["tm_value"].quantile(0.95)),
                       "top 5% by Mercato gap": gap(r["p50"] >= r["p50"].quantile(0.95)),
                       "bottom half by Mercato gap": gap(r["p50"] <= r["p50"].median()),
                       "market limit hit": f"{int(r['market_capped'].sum())} regulars"}
        nm = v["player_id"].map(names)
        for w in WATCH:
            hit = v[nm == w]
            if len(hit):
                x = hit.iloc[0]
                table.setdefault(w, {})[label] = f"€{x.p50 / 1e6:.0f}m"
                table[w]["TM"] = f"€{(x.tm_value or 0) / 1e6:.0f}m"
    print("\n=== compare: summary ===")
    print(json.dumps(rows, indent=2, ensure_ascii=False))
    print("\n=== compare: watch list (before contract terms) ===")
    print(pd.DataFrame(table).T.to_string())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true", help="fit and print only")
    ap.add_argument("--compare", action="store_true",
                    help="only compare the candidate settings (COMPARE); writes nothing")
    ap.add_argument("--backtest", action="store_true", help="also run the Transfermarkt backtest")
    args = ap.parse_args()
    d = load()
    names = dict(zip(d.players["player_id"], d.players["name"]))
    prep = prepare(d, current_rows(d))
    print(f"BSD match rows: {0 if d.bsd is None else len(d.bsd)}, "
          f"expert ratings: {0 if d.expert is None else len(d.expert)}")
    if args.compare:
        compare_runs(d, prep, names)
        return
    runs = {}
    for variant, (wname, market) in VARIANTS.items():
        if wname == "expert" and (d.expert is None or not len(d.expert)):
            print("no expert ratings yet (bsd_player_profile): skipping that variant")
            continue
        print(f"\n=== {VERSION} {variant} ===")
        weights = WEIGHTS_EXPERT if wname == "expert" else None
        result = fit(prep, weights=weights, market=market)
        v = result["values"]
        print(json.dumps(check(v, names), indent=2, ensure_ascii=False))
        report(d, v)
        if args.backtest and wname == "expert":
            print("backtest: BSD's expert ratings are today's only, so a year-ago backtest "
                  "can't use them without looking ahead. Judge this variant on the checks above.")
        elif args.backtest:
            if d.valuations is None:
                print("backtest needs data/tm/player_valuations.csv")
            else:
                print(json.dumps(backtest(d, weights=weights, names=names, market=market),
                                 indent=2, ensure_ascii=False))
        runs[variant] = (result, v)
    if not args.dry:
        for variant, (result, v) in runs.items():
            print(variant, save(result, v, variant))


if __name__ == "__main__":
    main()
