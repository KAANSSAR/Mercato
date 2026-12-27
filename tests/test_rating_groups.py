import pandas as pd

from mercato.model import rating as rt


def test_group_weights_win_over_their_line():
    f = pd.DataFrame({"group": ["DM", "CM"], "output": [0.0, 0.0], "duels": [2.0, 2.0]})
    ref = {"output": {"DM": (0.0, 1.0), "CM": (0.0, 1.0)}, "duels": {"DM": (0.0, 1.0), "CM": (0.0, 1.0)}}
    w = {"MID": {"output": 0.9, "duels": 0.1}, "DM": {"output": 0.1, "duels": 0.9}}
    z = rt._scores(f, ref, w)
    assert round(z["score"].iloc[0], 2) == 1.8  # the DM on his own weights
    assert round(z["score"].iloc[1], 2) == 0.2  # the CM on the midfield ones
