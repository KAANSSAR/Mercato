"""Model v3: BSD match stats in the rating, and the expert-ratings variant."""

import numpy as np
import pandas as pd
import pytest
from test_model import synthetic_world


def bsd_from(d, truth, seed=3, since=2023):
    """Per-match BSD rows for recent seasons, with each line's own actions tracking quality."""
    rng = np.random.default_rng(seed)
    a = d.apps[pd.to_datetime(d.apps["date"]) >= pd.Timestamp(f"{since}-07-01")]
    q = truth.loc[a["player_id"], "q"].to_numpy()
    sub = truth.loc[a["player_id"], "sub_position"].to_numpy()
    defender = np.isin(sub, ["Centre-Back", "Central Midfield"])
    n = len(a)
    lam = lambda base, k: base * np.exp(k * q)
    return pd.DataFrame({
        "player_id": a["player_id"].to_numpy(), "date": a["date"].to_numpy(),
        "minutes": a["minutes_played"].to_numpy(),
        "xg": rng.gamma(2, lam(0.06, 0.6) * truth.loc[a["player_id"], "scoring"].to_numpy() / 2),
        "xa": rng.gamma(2, lam(0.04, 0.6) / 2), "key_passes": rng.poisson(lam(1.0, 0.4)),
        "big_chances": rng.poisson(lam(0.1, 0.4)), "prog_carries": rng.poisson(lam(2, 0.3)),
        "tackles_won": rng.poisson(np.where(defender, lam(2.0, 0.6), 0.8)),
        "interceptions": rng.poisson(np.where(defender, lam(1.5, 0.6), 0.5)),
        "recoveries": rng.poisson(lam(4, 0.2)), "aerials_won": rng.poisson(lam(1.5, 0.3)),
        "clearances": rng.poisson(np.where(defender, lam(3, 0.3), 0.5)),
        "goals_prevented": np.where(sub == "Goalkeeper", rng.normal(0.15 * q, 0.5), np.nan),
        "has_xg": True}, index=range(n))


@pytest.fixture(scope="module")
def worlds():
    from mercato.model.bsd_features import prepare_bsd
    from mercato.model.train import current_rows
    from mercato.model.value import fit, prepare
    d, truth = synthetic_world()
    plain = fit(prepare(d, current_rows(d), min_test_moves=30), verbose=False)
    d.bsd = prepare_bsd(bsd_from(d, truth))
    d._prepared = None
    prep = prepare(d, current_rows(d), min_test_moves=30)
    return d, truth, plain, prep, fit(prep, verbose=False)


def test_window_features_shrink_and_skip_small_samples():
    from mercato.model.bsd_features import MIN_MINUTES, prepare_bsd, window_features
    t = pd.Timestamp("2026-06-30")
    rows = pd.DataFrame({"player_id": [1, 2, 3], "as_of": t, "group": "CB"})
    bsd = prepare_bsd(pd.DataFrame({
        "player_id": [1] * 20 + [2] * 2 + [3],
        "date": [t - pd.Timedelta(days=10 * i + 1) for i in range(20)]
        + [t - pd.Timedelta(days=5)] * 2 + [t + pd.Timedelta(days=5)],  # 3's game is after
        "minutes": 90, "tackles_won": [4] * 20 + [9, 9] + [9],
        "xg": None, "has_xg": [True] * 20 + [False, False, True]}))
    f, gm = window_features(rows, bsd)
    assert f.loc[0, "bsd_minutes_w"] == 1800
    assert f.loc[0, "tackles_won90"] == pytest.approx(4.0)  # he is the average
    assert np.isnan(f.loc[1, "tackles_won90"])  # 180 minutes < MIN_MINUTES
    assert 180 < MIN_MINUTES
    assert f.loc[2, "bsd_minutes_w"] == 0  # nothing from the future
    assert f.loc[0, "xg90"] == pytest.approx(0)  # no shots in xG-fed matches: 0, not unknown
    assert np.isnan(f.loc[1, "xg90"])
    assert gm["tackles_won"]["CB"] == pytest.approx(4.0)


def test_missing_parts_drop_out_instead_of_counting_as_average():
    from mercato.model.rating import COMPONENTS, WEIGHTS, _scores
    f = pd.DataFrame({"group": ["CB", "CB"], **{c: [1.0, 1.0] for c in COMPONENTS}})
    f.loc[1, ["defending", "creation"]] = np.nan
    ref = {c: {"CB": (0.0, 1.0)} for c in COMPONENTS}
    s = _scores(f, ref, WEIGHTS)
    assert s["score"].iloc[0] == pytest.approx(1.0)
    assert s["score"].iloc[1] == pytest.approx(1.0)  # not dragged down by the gap


def test_weights_sum_to_one_with_and_without_expert():
    from mercato.model.rating import WEIGHTS, WEIGHTS_EXPERT
    for ws in (WEIGHTS, WEIGHTS_EXPERT):
        for w in ws.values():
            assert sum(w.values()) == pytest.approx(1.0)


def test_bsd_stats_sharpen_defenders(worlds):
    _, truth, plain, _, rich = worlds
    def corr(r):
        v = r["values"]
        v = v[(v["group"] == "CB") & (v["minutes_best"] >= 900)]
        return np.corrcoef(v["rating"], truth.loc[v["player_id"], "q"])[0, 1]
    assert corr(rich) > corr(plain)


def test_players_without_bsd_still_get_a_rating(worlds):
    _, _, _, _, rich = worlds
    v = rich["values"]
    assert v["rating"].notna().all()
    comps = v["components"].iloc[0]
    assert "expert" not in comps  # no expert ratings loaded: the part isn't shown


def test_expert_variant_uses_the_expert_rating(worlds):
    from mercato.model.rating import WEIGHTS_EXPERT
    from mercato.model.value import fit
    _, truth, _, prep, rich = worlds
    prep = {**prep, "pool": prep["pool"].copy()}
    prep["pool"]["expert_raw"] = 60 + 8 * truth.loc[prep["pool"]["player_id"], "q"].to_numpy()
    ex = fit(prep, weights=WEIGHTS_EXPERT, verbose=False)["values"]
    assert "expert" in ex["components"].iloc[0]
    q = truth.loc[ex["player_id"], "q"].to_numpy()
    q0 = truth.loc[rich["values"]["player_id"], "q"].to_numpy()
    assert (np.corrcoef(ex["rating"], q)[0, 1]
            >= np.corrcoef(rich["values"]["rating"], q0)[0, 1] - 0.01)
