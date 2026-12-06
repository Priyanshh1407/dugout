"""Phase 6: Captain's Call decision points (no simulation)."""

import json
from pathlib import Path

from app.replay.decisions import find_decision_points
from app.sim.engine import simulate
from app.sim.state import PromoteBatter, apply_actions, state_at

DATA = Path(__file__).resolve().parents[2] / "web" / "public" / "data"


def test_last_over_is_a_decision_point(demo_match):
    assert any(d.innings == 2 and d.over == 20 and d.kind == "bowler" for d in find_decision_points(demo_match))


def test_no_duplicate_decisions(demo_match):
    pts = find_decision_points(demo_match)
    assert len({(d.innings, d.over, d.ball, d.kind) for d in pts}) == len(pts)


def test_options_respect_bowling_limits(demo_match):
    for d in find_decision_points(demo_match):
        if d.kind == "bowler":
            for b in d.options:
                if b == d.actual:
                    continue
                assert d.overs_bowled.get(b, 0) < 4 and b != d.previous_bowler


def test_the_20th_is_nawaz_or_iftikhar(demo_match):
    d = next(d for d in find_decision_points(demo_match) if (d.innings, d.over, d.kind) == (2, 20, "bowler"))
    assert d.actual == "Mohammad Nawaz" and set(d.options) == {"Mohammad Nawaz", "Iftikhar Ahmed"}


def test_who_walks_in_offers_the_real_next_batter(demo_match):
    """Regression: the crease used to be read from the next ball, so the batter who actually
    walked in was already 'in' and the question skipped him."""
    pts = {(d.innings, d.ball): d for d in find_decision_points(demo_match) if d.kind == "batter"}
    axar = pts[(2, 37)]    # Axar run out at 31/4: Hardik walked in
    hardik = pts[(2, 117)]  # Hardik out first ball of the 20th: Karthik walked in
    dk = pts[(2, 123)]      # Karthik stumped: Ashwin walked in
    assert (axar.actual, hardik.actual, dk.actual) == ("HH Pandya", "KD Karthik", "R Ashwin")
    assert axar.options[0] == "HH Pandya" and "KD Karthik" in axar.options


def test_vacant_slot_is_filled_after_a_promotion(demo_match):
    st = state_at(demo_match, 2, delivery=117, after_wicket=True)
    assert st.vacancy == "striker"
    base = apply_actions(st, [])
    assert base.striker == "KD Karthik" and base.vacancy is None
    promoted = apply_actions(st, [PromoteBatter(batter="R Ashwin")])
    assert promoted.striker == "R Ashwin"
    assert promoted.plans[2].order[promoted.next_in] == "KD Karthik"  # Karthik is now next


def test_vacant_state_simulates_the_same_as_the_real_crease(demo_match):
    """With no fork, the vacant state must play out exactly like the normal state."""
    a = simulate(state_at(demo_match, 2, delivery=117, after_wicket=True), n=400, seed=3)
    b = simulate(state_at(demo_match, 2, delivery=117), n=400, seed=3)
    assert a.win_prob == b.win_prob


def test_decisions_file_matches_the_finder(demo_match):
    ids = {d["id"] for d in json.loads((DATA / "decisions.json").read_text(encoding="utf-8"))}
    want = {f"{d.innings}-o{d.over}-bowler" if d.kind == "bowler" else f"{d.innings}-d{d.ball}-batter"
            for d in find_decision_points(demo_match)}
    assert ids == want


def test_reveals_name_the_real_choice(demo_match):
    reveals = json.loads((DATA / "reveals.json").read_text(encoding="utf-8"))
    for d in find_decision_points(demo_match):
        did = f"{d.innings}-o{d.over}-bowler" if d.kind == "bowler" else f"{d.innings}-d{d.ball}-batter"
        assert reveals[did]["actual"] == d.actual
