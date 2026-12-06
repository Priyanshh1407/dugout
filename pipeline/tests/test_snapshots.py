"""Invariants every ball timeline must satisfy. Runs on the committed fixture."""

from collections import Counter

from app.data.cricsheet import build_timeline
from app.data.models import phase_of


def test_score_and_wickets_never_go_down(mini_match):
    for inn in mini_match.innings:
        for a, b in zip(inn.balls, inn.balls[1:]):
            assert b.score >= a.score and b.wickets >= a.wickets


def test_score_is_sum_of_runs(mini_match):
    for inn in mini_match.innings:
        for a, b in zip(inn.balls, inn.balls[1:]):
            assert b.score == a.score + b.runs_total


def test_six_legal_balls_per_completed_over(mini_match):
    for inn in mini_match.innings:
        legal = Counter(b.over for b in inn.balls if b.is_legal)
        last = max(legal)
        for over, n in legal.items():
            assert n == 6 or over == last, f"over {over} has {n} legal balls"


def test_wides_and_noballs_are_not_legal(mini_match):
    for inn in mini_match.innings:
        for b in inn.balls:
            assert b.is_legal == ("wides" not in b.extras and "noballs" not in b.extras)


def test_bowling_limits(mini_match):
    for inn in mini_match.innings:
        plan = [o.bowler for o in inn.bowling_plan]
        assert max(Counter(plan).values()) <= 4
        assert all(a != b for a, b in zip(plan, plan[1:])), "same bowler in consecutive overs"


def test_free_hit_follows_noball_and_survives_wides(mini_match):
    for inn in mini_match.innings:
        for a, b in zip(inn.balls, inn.balls[1:]):
            if "noballs" in a.extras:
                assert b.free_hit
            if a.free_hit and "wides" in a.extras:
                assert b.free_hit, "a wide on a free hit keeps the free hit"
            if a.free_hit and a.is_legal:
                assert not b.free_hit or "noballs" in a.extras


def test_chase_fields_are_consistent(mini_match):
    for b in mini_match.innings[0].balls:
        assert b.target is not None
        assert b.runs_needed == max(b.target - b.score, 0)


def test_phase_boundaries():
    assert [phase_of(o) for o in (1, 6, 7, 15, 16, 20)] == [
        "powerplay", "powerplay", "middle", "middle", "death", "death"]


def test_free_hit_wide_carryover_synthetic():
    """No-ball, then a wide (still free hit), then a legal ball uses it up."""
    d = lambda **kw: {"batter": "A", "non_striker": "B", "bowler": "X",
                      "runs": {"batter": 0, "extras": 0, "total": 0}, **kw}
    raw = {
        "info": {"dates": ["2024-01-01"], "teams": ["T1", "T2"], "overs": 20,
                 "outcome": {"result": "no result"}},
        "innings": [{"team": "T1", "overs": [{"over": 0, "deliveries": [
            d(extras={"noballs": 1}, runs={"batter": 0, "extras": 1, "total": 1}),
            d(extras={"wides": 1}, runs={"batter": 0, "extras": 1, "total": 1}),
            d(),
            d(),
        ]}]}],
    }
    balls = build_timeline(raw, "x").innings[0].balls
    assert [b.free_hit for b in balls] == [False, True, True, False]
    assert [b.ball_in_over for b in balls] == [0, 0, 1, 2]


def test_retired_hurt_is_not_a_wicket():
    raw = {
        "info": {"dates": ["2024-01-01"], "teams": ["T1", "T2"], "overs": 20,
                 "outcome": {"result": "no result"}},
        "innings": [{"team": "T1", "overs": [{"over": 0, "deliveries": [
            {"batter": "A", "non_striker": "B", "bowler": "X",
             "runs": {"batter": 0, "extras": 0, "total": 0},
             "wickets": [{"player_out": "A", "kind": "retired hurt"}]},
        ]}]}],
    }
    inn = build_timeline(raw, "x").innings[0]
    assert inn.final_wickets == 0 and len(inn.wickets) == 1 and not inn.wickets[0].counts
