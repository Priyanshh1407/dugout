"""Which matches go into the fitting/backtest corpus (synthetic inputs, no data files)."""

from datetime import date

import pytest

from app.data.cricsheet import corpus_skip_reason

START, END = date(2022, 1, 1), date(2024, 12, 31)


def raw(day="2023-05-01", overs=20, outcome=None, innings=2, target_overs=20, super_over=False):
    inns = [{"team": "A", "overs": []}, {"team": "B", "overs": [], "target": {"runs": 150, "overs": target_overs}}][:innings]
    if super_over:
        inns.append({"team": "A", "overs": [], "super_over": True})
    return {"info": {"dates": [day], "overs": overs, "teams": ["A", "B"],
                     "outcome": outcome if outcome is not None else {"winner": "A", "by": {"runs": 10}}},
            "innings": inns}


def test_normal_match_is_kept():
    assert corpus_skip_reason(raw(), START, END) is None


@pytest.mark.parametrize("kwargs,reason", [
    ({"day": "2021-12-31"}, "out of date range"),
    ({"day": "2025-01-01"}, "out of date range"),
    ({"overs": 10}, "not 20 overs"),
    ({"outcome": {"result": "no result"}}, "no result / tie"),
    ({"outcome": {"result": "tie", "eliminator": "A"}}, "no result / tie"),
    ({"outcome": {"winner": "A", "by": {"runs": 5}, "method": "D/L"}}, "DLS or other method"),
    ({"outcome": {"winner": "A", "eliminator": "A"}}, "decided by Super Over"),
    ({"innings": 1}, "not two innings"),
    ({"target_overs": 17}, "reduced-overs chase"),
])
def test_skips(kwargs, reason):
    assert corpus_skip_reason(raw(**kwargs), START, END) == reason


def test_super_over_innings_do_not_count_as_regular_innings():
    assert corpus_skip_reason(raw(super_over=True), START, END) is None
