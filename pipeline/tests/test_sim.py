"""Phase 2: the simulator. Runs on the committed demo match + committed params.json."""

import time

import numpy as np
import pytest

from app.sim.engine import SimResult, load_params, simulate
from app.sim.fit import fit_params, shrink_multiplier
from app.sim.outcomes import K, classify
from app.sim.replay import forced_outcomes
from app.sim.state import BowlOver, PromoteBatter, Refused, apply_actions, complete_plan, state_at


@pytest.fixture(scope="module")
def chase14(demo_match):
    return state_at(demo_match, 2, over=14)


@pytest.fixture(scope="module")
def chase_start(demo_match):
    return state_at(demo_match, 2, over=1)


# ----------------------------------------------------------------------------- fitting

def test_shrinkage_pulls_small_samples_to_prior():
    assert abs(shrink_multiplier(count=4, balls=10, prior=0.1, k=120) - 1) < 0.25
    assert shrink_multiplier(count=400, balls=1000, prior=0.1, k=120) > 3
    assert shrink_multiplier(count=0, balls=0, prior=0.1, k=120) == 1


def test_fitted_rates_are_sensible():
    p = load_params()
    death, middle = np.array(p.base["death"]), np.array(p.base["middle"])
    assert death[4] + death[5] > middle[4] + middle[5]  # more boundaries at the death
    for row in p.base.values():
        assert abs(sum(row) - 1) < 1e-4
        assert 0.03 < row[6] < 0.10  # wicket rate per delivery


def test_fit_recovers_a_strong_batter():
    """Synthetic: one batter hits 4s twice as often as everyone else."""
    rng = np.random.default_rng(0)
    rows = []
    for i in range(20000):
        star = i % 10 == 0
        r = rng.random()
        runs = 4 if r < (0.2 if star else 0.1) else (1 if r < 0.6 else 0)
        rows.append(dict(match_id=1, date="2023-01-01", innings=1, batter="STAR" if star else f"B{i % 9}",
                         bowler=f"X{i % 5}", phase="middle", runs_total=runs, extra_type=None,
                         is_legal=True, wicket=False, runs_needed=np.nan, balls_left=np.nan,
                         legal_balls=1, score=0))
    import pandas as pd
    p = fit_params(pd.DataFrame(rows), betas=np.array([0.0]))
    assert p.bat["STAR"][4] > 1.6 and p.bat["B1"][4] < 1.1


# ----------------------------------------------------------------------------- state machine

def test_replay_mode_reproduces_real_innings(demo_match):
    """Feed the real outcomes through the engine: score, wickets and legal balls match
    after every delivery, and the striker matches on (almost) every ball."""
    for inn in (1, 2):
        st = state_at(demo_match, inn, delivery=0)
        trace = []
        simulate(st, n=1, seed=0, forced=forced_outcomes(demo_match, inn), trace=trace)
        balls = demo_match.innings_no(inn).balls
        assert len(trace) == len(balls)
        order = st.plans[inn].order
        strike_ok = 0
        for t, b in zip(trace, balls):
            assert (t[0], t[1], t[2]) == (b.score, b.wickets, b.legal_balls), f"inn {inn} {b.over}.{b.ball_in_over}"
        for t, nxt in zip(trace, balls[1:]):
            strike_ok += order[t[3]] == nxt.batter
        assert strike_ok / (len(balls) - 1) >= 0.97


def test_complete_plan_is_legal():
    plan = complete_plan(["A", "B", "A", "B", "C", "D"], ["A", "B", "C", "D", "E", "F"])
    assert len(plan) == 20
    assert all(a != b for a, b in zip(plan, plan[1:]))
    assert max(plan.count(x) for x in set(plan)) <= 4


def test_free_hit_never_takes_a_wicket(chase14):
    """With fake params where every ball is a wicket, a free hit still can't take one."""
    import copy
    p = copy.deepcopy(load_params())
    p.base = {ph: [0, 0, 0, 0, 0, 0, 1, 0, 0] for ph in p.base}
    s = apply_actions(chase14, [])
    for fh in (True, False):
        s.free_hit = fh
        trace = []
        simulate(s, n=1, seed=0, params=p, trace=trace)
        first_ball_wickets = trace[0][1]
        assert first_ball_wickets == s.wickets + (0 if fh else 1)


# ----------------------------------------------------------------------------- outputs

def test_win_probs_sum_to_one(chase_start):
    out = simulate(chase_start, n=2000, seed=1)
    assert abs(sum(out.win_prob.values()) + out.tie_prob - 1) < 1e-9


def test_full_match_from_first_ball_sums_to_one(demo_match):
    out = simulate(state_at(demo_match, 1, 1), n=1000, seed=1)
    assert abs(sum(out.win_prob.values()) + out.tie_prob - 1) < 1e-9
    assert [p.innings for p in out.projections] == [1, 2]


def test_seed_reproducible(chase14):
    assert simulate(chase14, n=1000, seed=7) == simulate(chase14, n=1000, seed=7)


def test_seed_stability(chase_start):
    a = simulate(chase_start, n=5000, seed=1).win_prob["India"]
    b = simulate(chase_start, n=5000, seed=2).win_prob["India"]
    assert abs(a - b) < 0.02


def test_no_change_fork_equals_baseline(chase14):
    """Common random numbers: a fork that changes nothing is identical to the baseline."""
    base = simulate(chase14, n=2000, seed=3)
    same = simulate(chase14, [BowlOver(bowler="Mohammad Nawaz", over=20)], n=2000, seed=3)
    assert base == same


def test_more_runs_needed_lowers_chase_odds(chase14):
    easy = simulate(chase14.with_target_delta(-20), n=2000, seed=3)
    hard = simulate(chase14.with_target_delta(+20), n=2000, seed=3)
    assert easy.win_prob["India"] > hard.win_prob["India"]


def test_band_widens_then_closes(chase_start):
    worm = simulate(chase_start, n=3000, seed=4).projection(2).worm
    width = [b.p90 - b.p10 for b in worm]
    assert width[5] > width[0]
    assert all(b.p10 <= b.p50 <= b.p90 for b in worm)


def test_form_spread_widens_the_range(chase_start):
    """The per-innings form factor (tuned to fix overconfidence) widens outcomes."""
    import copy
    p0 = copy.deepcopy(load_params())
    p0.form_sigma = 0.0
    p3 = copy.deepcopy(p0)
    p3.form_sigma = 0.3
    w0 = simulate(chase_start, n=3000, seed=0, params=p0).projection(2)
    w3 = simulate(chase_start, n=3000, seed=0, params=p3).projection(2)
    assert (w3.final_p90 - w3.final_p10) > (w0.final_p90 - w0.final_p10)


def test_committed_params_use_tuned_sigma():
    assert load_params().form_sigma == 0.3


def test_end_of_innings_state_is_final(demo_match):
    st = state_at(demo_match, 2, delivery=len(demo_match.innings_no(2).balls))
    out = simulate(st, n=200, seed=0)
    assert out.win_prob["India"] == 1.0


# ----------------------------------------------------------------------------- forks

def test_bowl_over_swap_keeps_quotas(chase14):
    s = apply_actions(chase14, [BowlOver(bowler="Shadab Khan", over=20)])
    plan = s.plans[2].plan
    assert plan[19] == "Shadab Khan" and plan[13] == "Mohammad Nawaz"
    assert max(plan.count(b) for b in set(plan)) <= 4


def test_fifth_over_refused(demo_match):
    st = state_at(demo_match, 2, over=20)  # Rauf has bowled all 4 by now
    out = simulate(st, [BowlOver(bowler="Haris Rauf", over=20)], n=10)
    assert out.refused and "4 overs" in out.reason


def test_back_to_back_refused(demo_match):
    st = state_at(demo_match, 2, over=18)  # Naseem bowled the 17th
    out = simulate(st, [BowlOver(bowler="Naseem Shah", over=18)], n=10)
    assert out.refused and ("consecutive" in out.reason or "4 overs" in out.reason)


def test_past_over_refused(chase14):
    out = simulate(chase14, [BowlOver(bowler="Shadab Khan", over=10)], n=10)
    assert out.refused and "already started" in out.reason


def test_unknown_player_refused(chase14):
    out = simulate(chase14, [BowlOver(bowler="Virat Kohli", over=20)], n=10)
    assert out.refused and "XI" in out.reason


def test_promote_batter(demo_match):
    st = state_at(demo_match, 2, over=8)
    nxt = st.plans[2].order[st.next_in + 1]
    s2 = apply_actions(st, [PromoteBatter(batter=nxt)])
    assert s2.plans[2].order[st.next_in] == nxt
    with pytest.raises(Refused):
        apply_actions(st, [PromoteBatter(batter="V Kohli")])  # already batting


# ----------------------------------------------------------------------------- speed

@pytest.mark.slow
def test_speed_budget(chase_start):
    simulate(chase_start, n=200, seed=0)  # warm-up
    t = time.perf_counter()
    simulate(chase_start, n=5000, seed=0)
    assert time.perf_counter() - t < 1.0
