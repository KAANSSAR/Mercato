"""Mercato's track record: the model re-run as of 1 July each past year, using only what
was known then (stats, fees and Transfermarkt's scale before that date), then scored on the
year that followed. Saved to track_record for the home page.

    uv run python -m mercato.model.track_record --dry        # print only
    uv run python -m mercato.model.track_record              # print and save
    uv run python -m mercato.model.track_record --years 2023 2024   # some years only

Per year:
- rank_agreement: how closely Mercato's order matched Transfermarkt's then (Spearman, regulars)
- quintiles: Transfermarkt's move over the next year for five groups, from the players Mercato
  rated furthest below Transfermarkt to furthest above, against peers of the same line and age
- spread: top group minus bottom group; positive means the market moved Mercato's way
- fees: for regulars sold in the next year, how far Mercato's value and Transfermarkt's value
  were from the fee actually paid (median miss and direction), and how often Mercato was
  closer; fees_all is the same over every player valued

Each year refits the whole model, so a full run takes a while (a few minutes a year).

The same refits also keep the history behind the data stories (value_history, fee_history):
every player's value as of each 1 July from HISTORY_FIRST, and the fees paid in the year after
it next to the value he had going in. Years before FIRST_YEAR are kept for the stories only.
"""

import argparse
import json

import numpy as np
import pandas as pd
from scipy.stats import spearmanr

from mercato.model.value import VERSION, backtest_rows, fit, load, prepare, regulars

FIRST_YEAR = 2019               # 1 July of each year from here, while a full year follows it
HISTORY_FIRST = 2017            # the stories go back further (the data is too thin before 2017)
FEE_MIN = 1_000_000              # ignore token fees


def refit(d, year: int):
    """The model as it would have run on 1 July of this year. None if too few players."""
    t0 = pd.Timestamp(f"{year}-07-01")
    rows, later, t0 = backtest_rows(d, 365, t0)
    if len(rows) < 500:
        return None
    prep = prepare(d, rows, t0)
    v = fit(prep, verbose=False)["values"]
    v = v.merge(rows[["player_id", "club_id"]].drop_duplicates("player_id"), on="player_id",
                how="left")
    return v, later, t0


def fees_after(d, t0) -> pd.DataFrame:
    """Each player's first fee of at least FEE_MIN in the year after t0."""
    t = d.transfers.copy()
    t["fee"] = pd.to_numeric(t["transfer_fee"], errors="coerce")
    t["date"] = pd.to_datetime(t["transfer_date"])
    t = t[(t["date"] > t0) & (t["date"] <= t0 + pd.Timedelta(days=365)) & (t["fee"] >= FEE_MIN)]
    return t.sort_values("date").groupby("player_id").head(1)


def history(d, v: pd.DataFrame, t0) -> tuple[pd.DataFrame, pd.DataFrame]:
    """The rows for value_history and fee_history from one refit."""
    names = dict(zip(d.players["player_id"], d.players["name"]))
    clubs = dict(zip(d.clubs["club_id"], d.clubs["name"]))
    h = v[["player_id", "club_id", "line", "age", "p50", "tm_value", "low_confidence"]].copy()
    h["regular"] = regulars(v).to_numpy()
    h["name"] = h["player_id"].map(names)
    h["club_name"] = h["club_id"].map(clubs)
    h = h.dropna(subset=["name", "p50"])
    f = fees_after(d, t0).merge(h, on="player_id", suffixes=("", "_then"))
    f = f[["player_id", "date", "from_club_id", "from_club_name", "to_club_id", "to_club_name",
           "fee", "p50", "tm_value", "regular", "low_confidence"]]
    return h, f


def score_year(d, year: int, fitted=None) -> dict | None:
    fitted = fitted or refit(d, year)
    if fitted is None:
        return None
    v, later, t0 = fitted
    reg = v[regulars(v) & ~v["low_confidence"]].copy()

    out: dict = {"players": len(v), "regulars": len(reg)}
    out["rank_agreement"] = round(float(spearmanr(reg["p50"], reg["tm_value"])[0]), 3)

    # did Transfermarkt move Mercato's way over the next year?
    m = reg.assign(tm_later=reg["player_id"].map(later))
    m = m[m["tm_later"] > 0].copy()
    m["gap0"] = np.log(m["p50"] / m["tm_value"])
    m["move"] = np.log(m["tm_later"] / m["tm_value"])
    band = (m["age"] // 2 * 2).clip(18, 34)
    for c in ("gap0", "move"):
        m[f"{c}_r"] = m[c] - m.groupby([m["line"], band])[c].transform("mean")
    m["q"] = pd.qcut(m["gap0_r"].rank(method="first"), 5, labels=False)
    by_q = m.groupby("q")["move_r"].mean()
    out["followed"] = len(m)
    out["quintiles"] = [round(float(np.exp(x) - 1), 4) for x in by_q]
    out["spread"] = round(float(np.exp(by_q.iloc[-1] - by_q.iloc[0]) - 1), 4)
    out["top_beat_peers"] = round(float((m.loc[m["q"] == 4, "move_r"] > 0).mean()), 3)

    # fees actually paid in the next year
    t = fees_after(d, t0)
    # regulars with a confident value: the players Mercato claims to value from their
    # football (a bench player's fee is a bet on potential, which Mercato doesn't price);
    # everyone too, for reference
    for key, pool in (("fees", reg), ("fees_all", v)):
        f = pool.merge(t[["player_id", "fee"]], on="player_id")
        f = f[f["tm_value"] > 0]
        if len(f) < 20:
            continue
        log_m, log_t = np.log(f["p50"] / f["fee"]), np.log(f["tm_value"] / f["fee"])
        miss_m, miss_t = np.abs(log_m), np.abs(log_t)
        out[key] = {
            "sales": len(f),
            "mercato_miss": round(float(np.exp(miss_m.median()) - 1), 4),
            "tm_miss": round(float(np.exp(miss_t.median()) - 1), 4),
            # typical direction: below zero means the value sat under the fee
            "mercato_bias": round(float(np.exp(log_m.median()) - 1), 4),
            "tm_bias": round(float(np.exp(log_t.median()) - 1), 4),
            "mercato_closer": round(float((miss_m < miss_t).mean()), 3),
            "within_half_mercato": round(float((miss_m <= np.log(1.5)).mean()), 3),
            "within_half_tm": round(float((miss_t <= np.log(1.5)).mean()), 3),
        }
    return out


def seasons(d, first: int = FIRST_YEAR) -> list[int]:
    """Every 1 July from first with at least 330 days of valuations after it, so new
    seasons join on their own as the data grows."""
    last = pd.to_datetime(d.valuations["date"]).max()
    return [y for y in range(first, last.year + 1)
            if last - pd.Timestamp(f"{y}-07-01") >= pd.Timedelta(days=330)]


def save(results: dict[int, dict]) -> None:
    from psycopg.types.json import Jsonb

    from mercato.db import connect

    with connect() as conn, conn.cursor() as cur:
        for year, r in results.items():
            cur.execute("""insert into track_record (as_of, model_version, players, metrics)
                           values (%s, %s, %s, %s)
                           on conflict (as_of) do update set model_version = excluded.model_version,
                             players = excluded.players, metrics = excluded.metrics,
                             computed_at = now()""",
                        (f"{year}-07-01", VERSION, r["players"], Jsonb(r)))
        conn.commit()


def num(x):
    return None if pd.isna(x) else x


def save_history(year: int, h: pd.DataFrame, f: pd.DataFrame) -> None:
    from mercato.db import connect

    as_of = f"{year}-07-01"
    with connect() as conn, conn.cursor() as cur:
        cur.execute("delete from value_history where as_of = %s", (as_of,))
        cur.execute("delete from fee_history where as_of = %s", (as_of,))
        with conn.pipeline():
            cur.executemany(
                "insert into value_history (as_of, tm_player_id, name, tm_club_id, club_name, "
                "line, age, value_eur, tm_value_eur, regular, low_confidence) "
                "values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                [(as_of, int(r.player_id), r.name, num(r.club_id) and int(r.club_id),
                  num(r.club_name), num(r.line), num(r.age) and float(r.age), float(r.p50),
                  num(r.tm_value) and float(r.tm_value), bool(r.regular), bool(r.low_confidence))
                 for r in h.itertuples()])
            cur.executemany(
                "insert into fee_history (as_of, tm_player_id, transfer_date, from_tm_club_id, "
                "from_club_name, to_tm_club_id, to_club_name, fee_eur, value_eur, tm_value_eur, "
                "regular, low_confidence) values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                [(as_of, int(r.player_id), r.date.date(), num(r.from_club_id) and int(r.from_club_id),
                  num(r.from_club_name), num(r.to_club_id) and int(r.to_club_id),
                  num(r.to_club_name), float(r.fee), float(r.p50),
                  num(r.tm_value) and float(r.tm_value), bool(r.regular), bool(r.low_confidence))
                 for r in f.itertuples()])
        conn.commit()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true", help="print only")
    ap.add_argument("--years", type=int, nargs="*", help="default: every season with a full year after it")
    ap.add_argument("--no-history", action="store_true", help="skip the stories' history")
    args = ap.parse_args()
    d = load()
    if d.valuations is None:
        raise SystemExit("needs data/tm/player_valuations.csv")
    results = {}
    years = args.years or seasons(d, FIRST_YEAR if args.no_history else HISTORY_FIRST)
    for y in years:
        print(f"as of 1 July {y} ...", flush=True)
        try:
            fitted = refit(d, y)
            if fitted is None:
                print("  skipped: too few players")
                continue
            if not args.no_history:
                h, f = history(d, fitted[0], fitted[2])
                print(f"  history: {len(h)} players, {len(f)} fees", flush=True)
                if not args.dry:
                    save_history(y, h, f)
            if y < FIRST_YEAR:
                continue
            r = score_year(d, y, fitted)
        except Exception as e:  # noqa: BLE001  an early year without enough history: skip, say why
            print(f"  skipped: {e}")
            continue
        results[y] = r
        print(json.dumps(r), flush=True)
    if results and not args.dry:
        save(results)
        print(f"saved {len(results)} years")


if __name__ == "__main__":
    main()
