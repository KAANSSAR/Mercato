from types import SimpleNamespace

import pandas as pd

from mercato.model import track_record as tr
from mercato.model.value import MIN_TM, REGULAR_MINUTES


def test_history_keeps_values_and_matches_fees_after_t0():
    d = SimpleNamespace(
        players=pd.DataFrame({"player_id": [1, 2, 3], "name": ["A", "B", "C"]}),
        clubs=pd.DataFrame({"club_id": [10, 20], "name": ["Club X", "Club Y"]}),
        transfers=pd.DataFrame({
            "player_id": [1, 1, 2, 3],
            "transfer_date": ["2020-08-01", "2021-01-10", "2020-05-01", "2020-09-01"],
            "from_club_id": [10, 20, 10, 20], "from_club_name": ["Club X", "Club Y", "Club X", "Club Y"],
            "to_club_id": [20, 30, 20, 10], "to_club_name": ["Club Y", "Z", "Club Y", "Club X"],
            "transfer_fee": [50e6, 60e6, 10e6, 500_000],
        }),
    )
    v = pd.DataFrame({
        "player_id": [1, 2, 3], "club_id": [10, 10, 20], "line": ["ATT", "MID", "DEF"],
        "age": [24.0, 30.0, 21.0], "p50": [40e6, 8e6, 2e6], "tm_value": [45e6, 9e6, None],
        "low_confidence": [False, False, True],
        "minutes_best": [REGULAR_MINUTES, 10, REGULAR_MINUTES], "minutes_1y": [0, 0, 0],
    })
    h, f = tr.history(d, v, pd.Timestamp("2020-07-01"))
    assert list(h["name"]) == ["A", "B", "C"]
    assert list(h["club_name"]) == ["Club X", "Club X", "Club Y"]
    assert list(h["regular"]) == [45e6 >= MIN_TM, False, False]
    # 1's first fee after 1 July, not the later one; 2's fee was before; 3's is a token fee
    assert list(f["player_id"]) == [1]
    assert f.iloc[0]["fee"] == 50e6 and f.iloc[0]["p50"] == 40e6
    assert f.iloc[0]["to_club_name"] == "Club Y"
