import pandas as pd

from mercato.sources.tm_datasets import move_kinds


def frame(rows):
    return pd.DataFrame(rows, columns=["transfer_date", "from_club_id", "to_club_id", "transfer_fee"])


def test_loan_and_its_end_and_paid_moves():
    t = frame([
        ("2018-07-01", 1, 2, 0.0),        # loan out
        ("2019-06-30", 2, 1, 0.0),        # back
        ("2022-07-01", 1, 3, 30e6),       # sold
        ("2012-07-01", 9, 1, 0.0),        # free youth move
    ])
    assert move_kinds(t) == ["loan", "end_of_loan", "transfer", "free"]


def test_loan_made_permanent_and_undisclosed():
    t = frame([("2020-08-01", 1, 2, 0.0), ("2021-06-01", 2, 4, None), ("2021-07-01", 2, 5, 5e6)])
    # 2 -> 4 is undisclosed; the loan to 2 still counts as a loan (it moves on from 2)
    assert move_kinds(t) == ["loan", None, "transfer"]
