import numpy as np
import pandas as pd

from mercato.scouting.twins import (
    KEYS,
    careers,
    nearest,
    season_label,
    standardise,
    twins_by_line,
)


def _seasons(n_players=6, seasons=(2024, 2025), line="ATT", seed=0):
    rng = np.random.default_rng(seed)
    rows = []
    for pid in range(1, n_players + 1):
        base = rng.normal(size=len(KEYS))
        for s in seasons:
            vals = base + rng.normal(scale=0.05, size=len(KEYS))
            rows.append({"player_id": pid, "season": s, "club_id": 10 + pid, "league": "GB1",
                         "group": "ST", "line": line, "age": 25.0, "minutes": 2000.0,
                         **dict(zip(KEYS, vals))})
    return pd.DataFrame(rows)


def test_season_label():
    assert season_label(2026) == "2025-26"
    assert season_label(2016) == "2015-16"


def test_standardise_centres_each_line_and_season():
    p = standardise(_seasons())
    for _, g in p.groupby(["line", "season"]):
        assert abs(g["z_g90"].median()) < 1e-9
        assert g["p_g90"].between(1, 100).all()


def test_nearest_never_returns_the_same_player():
    Z = np.array([[0.0, 0.0], [0.1, 0.0], [5.0, 5.0], [0.05, 0.0]])
    owner = np.array([1, 1, 2, 3])
    idx, dist = nearest(Z, owner, k=2)
    assert idx[0, 0] == 3  # row 1 is closer but is the same player
    assert idx[0, 1] == 2
    assert np.isclose(dist[0, 0], 0.05)
    for i in range(len(Z)):
        assert all(owner[j] != owner[i] for j in idx[i] if j >= 0)


def test_nearest_pads_when_there_are_too_few_others():
    Z = np.zeros((2, 3))
    idx, dist = nearest(Z, np.array([1, 2]), k=3)
    assert list(idx[0]) == [1, -1, -1]
    assert np.isinf(dist[0, 1])


def test_nearest_respects_candidates():
    Z = np.array([[0.0], [0.1], [1.0]])
    idx, _ = nearest(Z, np.array([1, 2, 3]), k=1, candidates=np.array([True, False, True]))
    assert idx[0, 0] == 2  # row 1 is closer but not a candidate


def test_a_players_own_other_season_is_never_his_twin():
    p = standardise(_seasons())
    tw = twins_by_line(p, "player_id", k=3)
    own = p["player_id"]
    assert (own.loc[tw["row"]].to_numpy() != own.loc[tw["twin_row"]].to_numpy()).all()
    for _, g in tw.groupby("row"):
        assert g.sort_values("rank")["distance"].is_monotonic_increasing


def test_twins_stay_within_a_line():
    p = standardise(pd.concat([_seasons(line="ATT"), _seasons(line="DEF", seed=1)
                               .assign(player_id=lambda x: x["player_id"] + 100)],
                              ignore_index=True))
    tw = twins_by_line(p, "player_id", k=3)
    assert (p.loc[tw["row"], "line"].to_numpy() == p.loc[tw["twin_row"], "line"].to_numpy()).all()


def test_careers_weight_seasons_by_minutes():
    p = standardise(_seasons(n_players=4))
    p.loc[(p["player_id"] == 1) & (p["season"] == 2024), "minutes"] = 3000.0
    c = careers(p).set_index("player_id")
    one = p[p["player_id"] == 1]
    expected = (one["z_g90"] * one["minutes"]).sum() / one["minutes"].sum()
    assert np.isclose(c.loc[1, "z_g90"], expected)
    assert c.loc[1, "seasons"] == 2 and c.loc[1, "first"] == 2024 and c.loc[1, "last"] == 2025


def test_build_runs_end_to_end_on_a_synthetic_world():
    from test_model import synthetic_world

    from mercato.scouting.twins import MIN_MINUTES, build

    d, _ = synthetic_world()
    seasons, career = build(d)
    assert len(seasons) > 50 and len(career) > 10
    assert (seasons["minutes"] >= MIN_MINUTES).all()
    assert {f"z_{k}" for k in KEYS} <= set(seasons.columns)
    tw = twins_by_line(seasons.reset_index(drop=True), "player_id", k=5)
    assert len(tw) > 0 and np.isfinite(tw["distance"]).all()


def test_one_season_per_other_player_by_default():
    p = standardise(_seasons(n_players=8, seasons=(2021, 2022, 2023, 2024)))
    tw = twins_by_line(p, "player_id", k=5)
    owners = p["player_id"]
    for _, g in tw.groupby("row"):
        assert owners.loc[g["twin_row"]].is_unique
        assert list(g["rank"]) == list(range(1, len(g) + 1))


def test_short_seasons_get_twins_but_are_never_anyones_twin():
    from mercato.scouting.twins import POOL_MINUTES

    p = _seasons(n_players=6)
    p.loc[p["player_id"] == 1, "minutes"] = POOL_MINUTES - 100
    p = standardise(p)
    assert not p.loc[p["player_id"] == 1, "in_pool"].any()
    tw = twins_by_line(p, "player_id", k=3, candidates=p["in_pool"])
    owners = p["player_id"]
    assert (owners.loc[tw["twin_row"]] != 1).all()
    assert (owners.loc[tw["row"]] == 1).any()  # he still has twins of his own
