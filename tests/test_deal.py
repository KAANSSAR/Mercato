import numpy as np
import pandas as pd

from mercato.model import deal


def test_contract_factor_follows_the_published_elasticity():
    f = deal.contract_factor(np.array([730.0, 365.0, np.nan, 900.0]), 900.0)
    assert abs(f[1] / f[0] - 0.5 ** 0.459) < 1e-9   # two years to one: about 27% off
    assert round(1 - f[1] / f[0], 2) == 0.27
    assert f[2] == 1.0 and f[3] == 1.0              # unknown, or typical: unchanged


def test_contract_days_clipped():
    today = pd.Timestamp("2026-12-21")
    d = deal.contract_days(pd.Series(["2026-12-25", "2040-06-30", None]), today)
    assert d[0] == deal.CONTRACT_FLOOR_DAYS and d[1] == deal.CONTRACT_CAP_DAYS and np.isnan(d[2])


def _events(n_clubs=6, rounds=2):
    rows, eid = [], 0
    for r in range(rounds):
        for h in range(1, n_clubs + 1):
            for a in range(1, n_clubs + 1):
                if h != a:
                    # lower id always wins: club 1 top, club n bottom
                    rows.append(("GB1", 2026, h, a, 2 if h < a else 0, 0 if h < a else 1))
                    eid += 1
    return pd.DataFrame(rows, columns=["league", "season", "home_club_id", "away_club_id",
                                       "home_goals", "away_goals"])


def test_table_and_pressure():
    t = deal.table(_events())
    assert list(t.sort_values("place")["club_id"]) == [1, 2, 3, 4, 5, 6]
    assert deal.pressured_clubs(_events()) == {4, 5, 6}
    # too few games: nobody under pressure yet
    early = _events(n_clubs=4, rounds=1)
    assert deal.pressured_clubs(early) == set()
    # an older season is ignored
    old = _events().assign(season=2025)
    assert deal.pressured_clubs(pd.concat([old.assign(home_goals=0, away_goals=3), _events()])) == {4, 5, 6}


def test_apply_scales_transfer_value_and_the_breakdown_still_adds_up():
    today = pd.Timestamp("2026-12-21")
    n = 60
    v = pd.DataFrame({"mercato_id": range(n), "p10": 5e6, "p50": 10e6, "p90": 20e6,
                      "breakdown": [{"start": 4e6, "steps": [["play", 6e6]], "end": 10e6}] * n})
    until = [today + pd.Timedelta(days=900)] * n
    until[0] = today + pd.Timedelta(days=365)
    info = pd.DataFrame({"mercato_id": range(n), "contract_until": until,
                         "club_id": [7] + [1] * (n - 1)})
    out = deal.apply(v, info, {7}, today, np.ones(n, bool))
    assert out.attrs["contract_ref_days"] == 900
    assert out.loc[1, "p50"] == 10e6                  # typical contract, no pressure
    f = (365 / 900) ** 0.459 * 0.9
    assert abs(out.loc[0, "p50"] - 10e6 * f) < 1
    b = out.loc[0, "breakdown"]
    assert [k for k, _ in b["steps"]] == ["play", "contract", "seller"]
    assert abs(b["start"] + sum(x for _, x in b["steps"]) - b["end"]) <= 2e5
