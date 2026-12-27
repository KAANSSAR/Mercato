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


def test_rates_are_shrunk_by_attempts_and_older_matches_count_as_unknown():
    from mercato.model.bsd_features import prepare_bsd, window_features
    t = pd.Timestamp("2026-06-30")
    rows = pd.DataFrame({"player_id": [1, 2, 3], "as_of": t, "group": "CB"})
    day = [t - pd.Timedelta(days=7 * i + 1) for i in range(10)]
    bsd = prepare_bsd(pd.DataFrame({
        "player_id": [1] * 10 + [2] * 10 + [3] * 10, "date": day * 3, "minutes": 90,
        "stats_v": [2] * 20 + [1] * 10,  # 3's matches were pulled before the new stats
        "aerials_won": [4] * 10 + [1] * 10 + [5] * 10, "aerials_lost": [1] * 10 + [4] * 10 + [0] * 10,
        "has_xg": True}))
    f, gm = window_features(rows, bsd)
    assert gm["aerial_pct"]["CB"] == pytest.approx(0.5)
    assert 0.5 < f.loc[0, "aerial_pct"] < 0.8 and 0.2 < f.loc[1, "aerial_pct"] < 0.5
    assert np.isnan(f.loc[2, "aerial_pct"])  # unknown, not 100% from zero losses


def test_possession_adjustment_and_prevention():
    from mercato.model.bsd_features import prepare_bsd
    b = prepare_bsd(pd.DataFrame({
        "player_id": [1, 2], "date": pd.Timestamp("2026-01-01"), "minutes": [90, 45], "stats_v": 2,
        "interceptions": [4, 4], "team_poss": [0.75, 0.25], "opp_xgf": [1.5, 1.5], "xga": [0.5, 2.5],
        "has_xg": True}))
    # the opponent at 25% of the ball doubles his four interceptions; at 75%, two thirds
    assert b["padj_interceptions"].tolist() == pytest.approx([8.0, 4 * 0.5 / 0.75])
    assert list(b["prevention"]) == [1.0, -0.5]  # 1 xG better over 90; 1 xG worse over 45


def test_extra_stats_read_bsd_names_and_report_coverage():
    from mercato.jobs import bsd_matches
    r = {"player_id": 9, "team_id": 1, "minutes_played": 90, "duel_won": 7, "challenge_lost": 2,
         "accurate_pass": 51, "total_pass": 60}
    (row,) = bsd_matches.player_rows(1, [r], {}, {})
    assert (row["duels_won"], row["dribbled_past"], row["passes"]) == (7, 2, 60)
    assert row["errors_goal"] == 0  # left out by BSD when zero
    cov = bsd_matches.coverage([r])
    assert cov["duels_won"] == 1.0 and cov["aerials_lost"] == 0.0


def test_busy_defenders_at_weak_sides_no_longer_win(worlds):
    """Defenders at weak sides make more tackles and interceptions but win fewer duels and
    concede more: v3.1 should rank defenders by quality better than the counting v3.0."""
    from mercato.model.bsd_features import prepare_bsd
    from mercato.model.rating import WEIGHTS_V30
    from mercato.model.train import current_rows
    from mercato.model.value import fit, prepare
    d, truth, *_ = worlds
    rng = np.random.default_rng(5)
    b = d.bsd.copy()
    q = truth.loc[b["player_id"], "q"].to_numpy()
    club_q = truth.loc[b["player_id"], "current_club_id"].map(
        truth.groupby("current_club_id")["q"].mean()).to_numpy()
    busy = np.exp(-0.8 * club_q)  # weak sides defend more
    n = len(b)
    b["stats_v"] = 2
    b["interceptions"] = rng.poisson(2.0 * busy)
    b["tackles_won"] = rng.poisson(2.0 * busy)
    win = 1 / (1 + np.exp(-(0.2 + 0.8 * q)))
    b["duels_won"] = rng.binomial(10, win)
    b["duels_lost"] = 10 - b["duels_won"]
    b["aerials_won"] = rng.binomial(4, win)
    b["aerials_lost"] = 4 - b["aerials_won"]
    b["tackles"] = rng.binomial(3, win) + 1
    b["dribbled_past"] = rng.binomial(3, 1 - win)
    b["passes"] = 50
    b["passes_accurate"] = rng.binomial(50, 0.75 + 0.1 * win)
    b["team_poss"] = 1 / (1 + np.exp(-club_q))
    b["opp_xgf"] = 1.3
    b["xga"] = np.clip(rng.normal(1.3 - 0.4 * club_q - 0.2 * q, 0.5, n), 0, None)
    d.bsd = prepare_bsd(b)
    d._prepared = None
    prep = prepare(d, current_rows(d), min_test_moves=30)

    def corr(weights):
        v = fit(prep, weights=weights, verbose=False)["values"]
        v = v[(v["group"] == "CB") & (v["minutes_best"] >= 900)]
        return np.corrcoef(v["rating"], truth.loc[v["player_id"], "q"])[0, 1]
    assert corr(None) > corr(WEIGHTS_V30)


def test_add_context_possession_xga_and_opponent_attack():
    from mercato.model.bsd_features import add_context
    rows = pd.DataFrame({
        "player_id": [1, 2, 3], "bsd_event_id": [10, 10, 11], "bsd_team_id": [100, 200, 100],
        "season": 2025, "home_bsd_id": [100, 100, 300], "away_bsd_id": [200, 200, 100],
        "home_xg": [2.0, 2.0, 1.0], "away_xg": [0.5, 0.5, 3.0]})
    touches = pd.DataFrame({"bsd_event_id": [10, 10, 11, 11], "bsd_team_id": [100, 200, 100, 300],
                            "t": [600.0, 400.0, 500.0, 500.0]})
    out = add_context(rows, touches)
    assert out["team_poss"].tolist() == pytest.approx([0.6, 0.4, 0.5])
    assert out["xga"].tolist() == [0.5, 2.0, 1.0]
    # opponent of 1 is 200 (xG 0.5); of 2 is 100 (2.0 at home, 3.0 away: 2.5); of 3 is 300 (1.0)
    assert out["opp_xgf"].tolist() == pytest.approx([0.5, 2.5, 1.0])
    assert out["has_xg"].all()


def test_matches_without_a_carries_feed_count_as_unknown():
    from mercato.model.bsd_features import prepare_bsd
    bsd = prepare_bsd(pd.DataFrame({
        "player_id": [1, 2, 1, 2], "bsd_event_id": [10, 10, 11, 11], "minutes": 90, "has_xg": True,
        "date": pd.to_datetime(["2025-09-01", "2025-09-01", "2026-09-01", "2026-09-01"]),
        "prog_carries": [0, 0, 3, 0]}))  # match 10 is from before BSD tracked carries
    old = bsd[bsd["bsd_event_id"] == 10]["prog_carries"]
    new = bsd[bsd["bsd_event_id"] == 11]["prog_carries"]
    assert old.isna().all() and list(new) == [3, 0]  # a real 0 in a tracked match stays 0
