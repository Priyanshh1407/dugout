"""Full demo-match checks against the official scorecard (committed JSON, no network)."""

from collections import Counter

import pytest

pytestmark = pytest.mark.slow


def test_final_scores(demo_match):
    pak, ind = demo_match.innings
    assert (pak.batting_team, pak.final_score, pak.final_wickets) == ("Pakistan", 159, 8)
    assert (ind.batting_team, ind.final_score, ind.final_wickets) == ("India", 160, 6)
    assert ind.target == 160
    assert demo_match.match.result == "India won by 4 wickets"


def test_every_ball_from_first_to_last(demo_match):
    for inn in demo_match.innings:
        assert inn.balls[0].delivery == 0 and inn.balls[0].over == 1
        assert [b.delivery for b in inn.balls] == list(range(len(inn.balls)))
        assert inn.legal_balls == 120


@pytest.mark.parametrize("batter,runs,balls", [
    ("V Kohli", 82, 53), ("HH Pandya", 40, 37),
    ("Shan Masood", 52, 42), ("Iftikhar Ahmed", 51, 34),
])
def test_batter_scorecard(demo_match, batter, runs, balls):
    r = Counter(); faced = Counter()
    for inn in demo_match.innings:
        for b in inn.balls:
            r[b.batter] += b.runs_batter
            faced[b.batter] += "wides" not in b.extras
    assert (r[batter], faced[batter]) == (runs, balls)


def test_dismissed_batters_never_come_back(demo_match):
    """The cricket version of "retired cars never reappear"."""
    for inn in demo_match.innings:
        out: set[str] = set()
        for b in inn.balls:
            assert b.batter not in out and b.non_striker not in out, f"{b.over}: dismissed batter is back"
            out |= {d.player_out for d in b.dismissals if d.counts}


def test_teams_bat_and_bowl_from_their_own_xi(demo_match):
    players = demo_match.match.players
    for inn in demo_match.innings:
        for b in inn.balls:
            assert b.batter in players[inn.batting_team] and b.non_striker in players[inn.batting_team]
            assert b.bowler in players[inn.bowling_team]


def test_phases_in_demo_match(demo_match):
    for inn in demo_match.innings:
        assert {b.phase for b in inn.balls if b.over == 6} == {"powerplay"}
        assert {b.phase for b in inn.balls if b.over == 16} == {"death"}


def test_india_31_for_4(demo_match):
    fourth = next(b for b in demo_match.innings[1].balls if b.wickets == 4)
    assert fourth.score == 31


def test_bowling_plan_is_legal_in_both_innings(demo_match):
    for inn in demo_match.innings:
        plan = [o.bowler for o in inn.bowling_plan]
        assert len(plan) == 20
        assert max(Counter(plan).values()) <= 4
        assert all(a != b for a, b in zip(plan, plan[1:]))


def test_nawaz_bowled_the_last_over_with_a_free_hit(demo_match):
    last = [b for b in demo_match.innings[1].balls if b.over == 20]
    assert {b.bowler for b in last} == {"Mohammad Nawaz"}
    assert any("noballs" in b.extras for b in last)
    assert sum(b.free_hit for b in last) == 2  # the wide, then the 3 byes
    assert last[-1].runs_needed == 0


def test_pakistan_had_only_nawaz_left_for_the_20th(demo_match):
    plan = [o.bowler for o in demo_match.innings[1].bowling_plan[:19]]
    used = Counter(plan)
    frontline = {"Shaheen Shah Afridi", "Naseem Shah", "Haris Rauf", "Shadab Khan", "Mohammad Nawaz"}
    left = {b for b in frontline if used[b] < 4 and b != plan[-1]}
    assert left == {"Mohammad Nawaz"}
