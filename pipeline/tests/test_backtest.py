"""Phase 3: the backtest. Metric maths is checked by hand on toy data; the exit criteria
run (marked slow) on a committed sample of 2024 matches the model never saw."""

from pathlib import Path

import numpy as np
import pytest

from scripts import backtest as bt
from scripts.build_match import DEMO_MATCH_ID

FIXTURE = Path(__file__).parent / "fixtures" / "backtest_matches.json.gz"


def _row(p, won, actual, p10=100, p50=120, p90=140, naive=None, over=11, tie=0.0):
    return bt.StartResult("m", over, p, tie, 0.5, won, actual, p10, p50, p90, naive)


def test_brier_matches_hand_calc():
    r = bt.BacktestResult(3, [_row(0.8, True, 120), _row(0.3, False, 120), _row(0.6, False, 120)])
    # (0.2² + 0.3² + 0.6²) / 3
    assert r.summary(11)["brier_sim"] == pytest.approx((0.04 + 0.09 + 0.36) / 3)
    assert r.summary(11)["brier_coin"] == pytest.approx(0.25)


def test_ties_count_half():
    r = bt.BacktestResult(1, [_row(0.4, True, 120, tie=0.2)])
    assert r.summary(11)["brier_sim"] == pytest.approx((1 - 0.5) ** 2)


def test_coverage_and_mae_match_hand_calc():
    r = bt.BacktestResult(4, [_row(0.5, True, 100, naive=110), _row(0.5, True, 140, naive=130),
                              _row(0.5, True, 150, naive=150), _row(0.5, True, 90, naive=90)])
    s = r.summary(11)
    assert s["coverage_80"] == 0.5          # 100 and 140 are inside [100, 140]; 150 and 90 are not
    assert s["mae_sim"] == pytest.approx((20 + 20 + 30 + 30) / 4)
    assert s["mae_naive"] == pytest.approx((10 + 10 + 0 + 0) / 4)


def test_calibration_buckets():
    r = bt.BacktestResult(4, [_row(0.05, False, 1), _row(0.08, True, 1), _row(0.92, True, 1), _row(0.95, True, 1)])
    cal = r.calibration(bins=10)
    assert [c["n"] for c in cal] == [2, 2]
    assert cal[0]["actual"] == 0.5 and cal[1]["actual"] == 1.0


def test_logistic_baseline_is_monotonic():
    coef = __import__("json").loads(bt.BASELINE_PATH.read_text())["coef"]
    p = lambda need, balls, w: bt.logistic_prob(coef, [need], [balls], [w])[0]
    assert p(30, 60, 2) > p(90, 60, 2)       # fewer runs needed -> better
    assert p(60, 60, 2) > p(60, 60, 7)       # more wickets in hand -> better


def test_demo_match_excluded():
    assert DEMO_MATCH_ID not in bt.FIT_IDS and DEMO_MATCH_ID not in bt.TEST_IDS


@pytest.mark.skipif(not bt.FIT_MATCHES, reason="corpus not built")
def test_no_time_leak():
    assert max(m.date for m in bt.FIT_MATCHES) < min(m.date for m in bt.TEST_MATCHES)


@pytest.fixture(scope="module")
def fixture_result():
    return bt.run_backtest(matches=FIXTURE, n=1000, seed=0)


@pytest.mark.slow
def test_fixture_matches_are_2024_and_unseen(fixture_result):
    import gzip, json
    data = json.loads(gzip.decompress(FIXTURE.read_bytes()))
    assert all(t["match"]["date"] >= bt.TEST_START for t in data)
    assert DEMO_MATCH_ID not in {t["match"]["id"] for t in data}


@pytest.mark.slow
def test_beats_run_rate_projection_after_15_overs(fixture_result):
    s = fixture_result.summary(16)
    assert s["mae_sim"] < s["mae_naive"]


def test_full_run_score_mae_known_miss_is_pinned():
    """Full 2024 run (committed summary): after 10 overs the sim's score MAE does NOT beat
    the run-rate projection (13.6 vs 13.4, a documented miss; see docs/backtest.md).
    Pin it so a later change can't make it quietly worse; after 15 overs it must win."""
    import json
    rows = {r["start_over"]: r for r in json.loads((bt.PROCESSED / "backtest_summary.json").read_text())["rows"]}
    assert rows[11]["mae_sim"] <= rows[11]["mae_naive"] + 0.5
    assert rows[16]["mae_sim"] < rows[16]["mae_naive"]
    assert all(0.70 <= rows[o]["coverage_80"] <= 0.90 for o in rows)
    assert all(rows[o]["brier_sim"] <= rows[o]["brier_logit"] + 0.01 for o in rows)


@pytest.mark.slow
def test_brier_beats_coin_and_is_close_to_logistic(fixture_result):
    for over in bt.START_OVERS:
        s = fixture_result.summary(over)
        assert s["brier_sim"] < 0.25
        assert s["brier_sim"] <= s["brier_logit"] + 0.02  # small sample: looser than the full-run 0.01


@pytest.mark.slow
def test_interval_coverage_is_calibrated(fixture_result):
    assert 0.70 <= fixture_result.coverage_80 <= 0.90


def test_site_copy_of_the_report_matches_docs():
    root = Path(__file__).resolve().parents[2]
    assert (root / "web/src/content/backtest.md").read_bytes() == (root / "docs/backtest.md").read_bytes()
    assert (root / "web/public/backtest_calibration.svg").read_bytes() == (root / "docs/backtest_calibration.svg").read_bytes()
