"""Deal terms on top of transfer value: his contract, and a seller under pressure.

Transfer value says what the market pays for a player like him. Two things in the deal
itself move the fee a club actually pays (Sidney Broutinovski's point on the launch post):

1. Contract length. A selling club's leverage is the time it can keep him, so the fee falls
   as the contract runs down. CIES Football Observatory's fee model (Poli, Besson & Ravenel,
   Dec 2026, preprints.org 202612.1288) has fees rising with remaining contract days to the
   power 0.459, capped at five years: going from two years left to one cuts the fee about
   27%. Mercato uses that published elasticity, relative to the typical regular's remaining
   contract, so a player on a typical contract is unchanged.

2. Seller pressure. A club that must sell rarely gets full value. There's no free data on
   club finances, and the same CIES study found the selling club's finances added nothing
   to its fee model, so this is deliberately small and an assumption: 10% off for players
   at a club in the relegation places (bottom three) once ten league games are played.

Transfer value only. Performance value is how he plays and nothing else.
"""

import numpy as np
import pandas as pd

CONTRACT_ELASTICITY = 0.459
CONTRACT_CAP_DAYS = 1825   # five years, as in the CIES model
CONTRACT_FLOOR_DAYS = 30   # a month left: he can sign a pre-contract elsewhere anyway
FACTOR_RANGE = (0.2, 1.4)
SELLER_DISCOUNT = 0.10     # Mercato's assumption, not an estimate
SELLER_MIN_GAMES = 10
RELEGATION_PLACES = 3


def contract_days(until: pd.Series, today: pd.Timestamp) -> np.ndarray:
    d = (pd.to_datetime(until, errors="coerce") - today).dt.days.to_numpy(float)
    return np.where(np.isnan(d), np.nan, np.clip(d, CONTRACT_FLOOR_DAYS, CONTRACT_CAP_DAYS))


def contract_factor(days: np.ndarray, ref_days: float) -> np.ndarray:
    """(days / typical days) ^ 0.459; 1 where the contract is unknown."""
    f = (np.asarray(days, float) / ref_days) ** CONTRACT_ELASTICITY
    return np.where(np.isnan(f), 1.0, np.clip(f, *FACTOR_RANGE))


def table(events: pd.DataFrame) -> pd.DataFrame:
    """This season's league table from results: club_id, league, played, points, gd, place."""
    e = events.dropna(subset=["home_goals", "away_goals", "home_club_id", "away_club_id"])
    if e.empty:
        return pd.DataFrame(columns=["club_id", "league", "played", "points", "gd", "place", "clubs"])
    e = e[e["season"] == e.groupby("league")["season"].transform("max")]
    hg, ag = e["home_goals"].astype(int), e["away_goals"].astype(int)
    side = lambda club, gf, ga: pd.DataFrame({
        "club_id": club.astype(int), "league": e["league"], "gf": gf, "ga": ga,
        "points": np.select([gf > ga, gf == ga], [3, 1], 0)})
    t = pd.concat([side(e["home_club_id"], hg, ag), side(e["away_club_id"], ag, hg)])
    t = t.groupby(["league", "club_id"]).agg(played=("points", "size"), points=("points", "sum"),
                                             gf=("gf", "sum"), ga=("ga", "sum")).reset_index()
    t["gd"] = t["gf"] - t["ga"]
    t = t.sort_values(["league", "points", "gd", "gf"], ascending=[True, False, False, False])
    t["place"] = t.groupby("league").cumcount() + 1
    t["clubs"] = t.groupby("league")["club_id"].transform("size")
    return t


def pressured_clubs(events: pd.DataFrame) -> set[int]:
    """Clubs in the bottom three of their league with enough games played."""
    t = table(events)
    t = t[(t["played"] >= SELLER_MIN_GAMES) & (t["place"] > t["clubs"] - RELEGATION_PLACES)]
    return set(t["club_id"].astype(int))


def apply(v: pd.DataFrame, info: pd.DataFrame, pressured: set[int], today: pd.Timestamp,
          regular: np.ndarray) -> pd.DataFrame:
    """v: values with mercato_id, p10/p50/p90 and breakdown. info: mercato_id, contract_until,
    club_id. Scales the values and adds the two steps to each breakdown, so it still adds up."""
    v = v.copy()
    info = info.set_index("mercato_id")
    mid = v["mercato_id"].to_numpy()
    days = contract_days(info["contract_until"].reindex(mid).reset_index(drop=True), today)
    known = ~np.isnan(days) & regular
    ref = float(np.median(days[known])) if known.sum() >= 50 else 900.0
    cf = contract_factor(days, ref)
    club = info["club_id"].reindex(mid).to_numpy()
    sf = np.where([c in pressured for c in club], 1 - SELLER_DISCOUNT, 1.0)
    before = v["p50"].to_numpy(float)
    for c in ("p10", "p50", "p90"):
        v[c] = v[c].to_numpy(float) * cf * sf
    v["contract_factor"], v["seller_factor"] = cf, sf
    if "breakdown" in v:
        out = []
        for b, p, a, s in zip(v["breakdown"], before, cf, sf):
            if not b:
                out.append(b)
                continue
            steps = list(b["steps"])
            dc, ds = p * (a - 1), p * a * (s - 1)
            if abs(dc) >= 5e4:
                steps.append(["contract", round(dc, -5)])
            if ds:
                steps.append(["seller", round(ds, -5)])
            out.append({**b, "steps": steps, "end": round(p * a * s, -5)})
        v["breakdown"] = out
    v.attrs["contract_ref_days"] = ref
    return v
