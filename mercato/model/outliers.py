"""Where Mercato and Transfermarkt disagree most, and what the disagreements have in common.

    uv run python -m mercato.model.outliers

Fits the live model (transfer value, as the site shows by default; --performance for
performance value) and, for today's regulars, prints:

1. the biggest gaps each way, with what drives each player's rating
2. the typical gap by age, position, league, team strength, Champions League football,
   rating level, and age against rating level (the elite-over-30 question)
3. one regression of the gap on all of those at once, so a pattern that is really
   another one in disguise (old players at weaker clubs, say) is told apart

A gap here is log(Mercato / Transfermarkt) shown as a percentage: +100% means Mercato is
twice Transfermarkt. A group whose typical gap is far from zero is a systematic error;
single players far from zero are opinions, which is the point of the site.
"""

import numpy as np
import pandas as pd

from mercato.model.train import current_rows, load
from mercato.model.value import fit, prepare, regulars

AGE_BANDS = [0, 21, 24, 27, 29, 31, 33, 99]
AGE_LABELS = ["<=21", "22-24", "25-27", "28-29", "30-31", "32-33", "34+"]


def pct(x: float) -> str:
    return f"{np.exp(x) - 1:+.0%}"


def table(v: pd.DataFrame, by, title: str) -> None:
    g = v.groupby(by, observed=True)["lg"].agg(["median", "mean", "count"])
    g["typical gap"] = g["median"].map(pct)
    g["mean gap"] = g["mean"].map(pct)
    print(f"\n{title}")
    print(g[["typical gap", "mean gap", "count"]].to_string())


def frame(d, result, prep) -> pd.DataFrame:
    v = result["values"]
    pool = prep["pool"].set_index("player_id")
    v = v[regulars(v)].copy()
    for c in ("club_elo", "league", "club_id", "ucl_share_2y"):
        v[c] = v["player_id"].map(pool[c]) if c in pool else np.nan
    names = dict(zip(d.players["player_id"], d.players["name"]))
    clubs = dict(zip(d.clubs["club_id"], d.clubs["name"])) if "name" in d.clubs else {}
    v["name"] = v["player_id"].map(names)
    v["club"] = v["club_id"].map(clubs)
    v["lg"] = np.log(v["p50"] / v["tm_value"])
    v["age_band"] = pd.cut(v["age"], AGE_BANDS, labels=AGE_LABELS)
    v["team"] = pd.qcut(v["club_elo"].rank(method="first"), 3,
                        labels=["weaker third", "middle third", "strongest third"])
    v["ucl"] = np.where(v["ucl_share_2y"].fillna(0) > 0.1, "UCL regular", "no UCL")
    v["level"] = pd.qcut(v["rating"].rank(method="first"), [0, 0.5, 0.8, 0.95, 1],
                         labels=["bottom half", "50-80th", "80-95th", "top 5%"])
    return v


def drivers(r) -> str:
    z = {k[2:]: r[k] for k in r.index if k.startswith("z_") and np.isfinite(r[k])}
    top = sorted(z.items(), key=lambda kv: -abs(kv[1]))[:3]
    return ", ".join(f"{k} {x:+.1f}" for k, x in top)


def regression(v: pd.DataFrame) -> None:
    """The gap on everything at once: each row is that factor's effect with the others
    held fixed (against: age 25-27, a midfielder, the middle third, no UCL, 50-80th)."""
    X = pd.get_dummies(v[["age_band", "line", "team", "ucl", "level", "league"]].astype(str),
                       drop_first=False, dtype=float)
    base = ["age_band_25-27", "line_MID", "team_middle third", "ucl_no UCL", "level_50-80th"]
    lg_base = [c for c in X if c.startswith("league_")][:1]
    X = X.drop(columns=[c for c in base + lg_base if c in X])
    X.insert(0, "const", 1.0)
    y = v["lg"].to_numpy()
    coef, *_ = np.linalg.lstsq(X.to_numpy(), y, rcond=None)
    resid = y - X.to_numpy() @ coef
    sigma2 = resid @ resid / max(len(y) - X.shape[1], 1)
    cov = sigma2 * np.linalg.pinv(X.to_numpy().T @ X.to_numpy())
    se = np.sqrt(np.diag(cov))
    out = pd.DataFrame({"effect": [pct(c) for c in coef], "t": np.round(coef / se, 1)},
                       index=X.columns)
    out = out.drop(index="const")
    print("\nAll at once (effect with the others held fixed; |t| above 2 is a real pattern)")
    print(out.reindex(out["t"].abs().sort_values(ascending=False).index).to_string())


def main():
    import argparse

    ap = argparse.ArgumentParser()
    ap.add_argument("--performance", action="store_true",
                    help="performance value (no league, club, UCL or age terms)")
    args = ap.parse_args()
    d = load()
    prep = prepare(d, current_rows(d))
    result = fit(prep, market=not args.performance, verbose=False)
    if result.get("market"):
        from mercato.model.value import market_effects
        print("Market terms (effect on value with how he plays held fixed):",
              market_effects(result["market"]))
    v = frame(d, result, prep)
    pd.set_option("display.width", 220)
    cols = ["name", "club", "age", "group", "rating", "p50", "tm_value", "gap", "why"]
    v["why"] = v.apply(drivers, axis=1)
    show = v.assign(p50=(v["p50"] / 1e6).round(0), tm_value=(v["tm_value"] / 1e6).round(0),
                    gap=v["lg"].map(pct), age=v["age"].round(1), rating=v["rating"].round(1))
    print(f"{len(v)} regulars. Typical gap {pct(v['lg'].median())}; "
          f"{(v['lg'].abs() > np.log(1.5)).mean():.0%} more than 50% off either way.")
    print("\nMercato far above Transfermarkt (€m)")
    print(show.sort_values("lg", ascending=False).head(25)[cols].to_string(index=False))
    print("\nMercato far below Transfermarkt (€m)")
    print(show.sort_values("lg").head(25)[cols].to_string(index=False))
    table(v, "age_band", "By age")
    table(v, "group", "By position")
    table(v, "league", "By league")
    table(v, "team", "By team strength (club Elo)")
    table(v, "ucl", "By Champions League football (last two seasons)")
    table(v, "level", "By rating level")
    g = v.groupby(["level", "age_band"], observed=True)["lg"].agg(["median", "count"])
    g = g[g["count"] >= 5]
    print("\nAge against rating level (typical gap, groups of 5+)")
    print(g["median"].map(pct).unstack("age_band").fillna("").to_string())
    regression(v)


if __name__ == "__main__":
    main()
