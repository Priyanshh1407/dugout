"""Match state at any point, the plans (batting order, bowler per over) and fork actions.

A state is "just before delivery d of innings i". Plans cover the whole innings; the
engine only reads the future part. Forks edit the future part of a plan and are checked
against the rules before anything is simulated.
"""

from __future__ import annotations

import copy
from collections import Counter
from dataclasses import dataclass, field
from typing import Literal

from pydantic import BaseModel

from app.data.models import MatchTimeline

OVERS = 20
QUOTA = 4


# ----------------------------------------------------------------------------- actions

class BowlOver(BaseModel):
    """`bowler` bowls `over` (1-based). If they were due to bowl another future over,
    the two overs swap, so every bowler's quota stays the same."""
    type: Literal["bowl_over"] = "bowl_over"
    bowler: str
    over: int
    innings: int | None = None  # default: the innings in progress


class PromoteBatter(BaseModel):
    """`batter` comes in at the next wicket."""
    type: Literal["promote_batter"] = "promote_batter"
    batter: str
    innings: int | None = None


Action = BowlOver | PromoteBatter


class Refused(Exception):
    """A fork that breaks the rules. The message is shown to the fan."""


# ----------------------------------------------------------------------------- state

@dataclass
class InningsPlan:
    number: int
    batting_team: str
    bowling_team: str
    order: list[str]  # full batting order: who actually batted, then the rest of the XI
    plan: list[str]   # bowler for each of the 20 overs
    real_plan_len: int  # how many overs of `plan` are what really happened
    bowling_xi: list[str] = field(default_factory=list)


@dataclass
class MatchState:
    match_id: str
    teams: list[str]
    innings: int            # innings in progress (1 or 2)
    delivery: int           # index of the next delivery within that innings
    score: int
    wickets: int
    legal: int              # legal balls bowled so far
    striker: str
    non_striker: str
    next_in: int            # index in plans[innings].order of the next batter in
    free_hit: bool
    target: int | None      # set when innings == 2
    plans: dict[int, InningsPlan] = field(default_factory=dict)
    vacancy: str | None = None  # "striker"/"non_striker" just after a wicket: filled from the
                                # batting order when the simulation starts (after any promotion)

    @property
    def over(self) -> int:
        """1-based over the next legal ball belongs to."""
        return self.legal // 6 + 1

    def with_target_delta(self, delta: int) -> "MatchState":
        """Same state, target moved by `delta` runs (for sanity tests)."""
        s = copy.deepcopy(self)
        s.target = (s.target or 0) + delta
        return s


def complete_plan(real: list[str], bowlers_xi: list[str]) -> list[str]:
    """Fill overs that never happened in reality (chase ended early, all out) with a
    legal, deterministic choice: the bowler with the most overs left who didn't bowl the
    previous over, preferring bowlers who actually bowled in this innings."""
    plan = list(real)
    used = Counter(plan)
    regulars = list(dict.fromkeys(real))  # in order of first appearance
    pool = regulars + [p for p in bowlers_xi if p not in regulars]
    while len(plan) < OVERS:
        prev = plan[-1] if plan else None
        options = [b for b in pool if used[b] < QUOTA and b != prev]
        best = max(options, key=lambda b: (b in regulars, QUOTA - used[b], -pool.index(b)))
        plan.append(best)
        used[best] += 1
    return plan


def innings_plan(tl: MatchTimeline, number: int) -> InningsPlan:
    inn = tl.innings_no(number)
    xi_bat = tl.match.players.get(inn.batting_team, [])
    xi_bowl = tl.match.players.get(inn.bowling_team, [])
    order = list(inn.batting_order) + [p for p in xi_bat if p not in inn.batting_order]
    real = [o.bowler for o in inn.bowling_plan]
    return InningsPlan(number, inn.batting_team, inn.bowling_team, order,
                       complete_plan(real, xi_bowl), len(real), list(xi_bowl))


def state_at(tl: MatchTimeline, innings: int, over: int = 1, delivery: int | None = None,
             after_wicket: bool = False) -> MatchState:
    """State just before the first delivery of `over` (1-based), or before `delivery`.

    after_wicket: the state at the moment a wicket has just fallen, before the new batter is
    chosen. The new batter's slot is left vacant (see apply_actions), so "who walks in?" is still
    an open question. Without it, the crease is read from the next ball, which already shows
    who walked in."""
    inn = tl.innings_no(innings)
    balls = inn.balls
    if delivery is None:  # list position of the over's first delivery
        delivery = next((i for i, b in enumerate(balls) if b.over == over), len(balls))
    plans = {i.number: innings_plan(tl, i.number) for i in tl.innings}

    if delivery < len(balls):
        striker, non_striker = balls[delivery].batter, balls[delivery].non_striker
    else:  # innings already over: use the last pair
        striker, non_striker = balls[-1].batter, balls[-1].non_striker
    seen = {n for b in balls[:delivery] for n in (b.batter, b.non_striker)} | {striker, non_striker}
    vacancy = None
    prev_ball = balls[delivery - 1] if delivery > 0 else None
    if after_wicket and prev_ball and prev_ball.dismissals and delivery < len(balls):
        before = {n for b in balls[:delivery] for n in (b.batter, b.non_striker)}
        newcomer = next((n for n in (striker, non_striker) if n not in before), None)
        if newcomer:
            seen.discard(newcomer)
            vacancy = "striker" if newcomer == striker else "non_striker"
    order = plans[innings].order
    next_in = max(order.index(n) for n in seen) + 1

    prev = balls[delivery - 1] if delivery > 0 else None
    return MatchState(
        match_id=tl.match.id,
        teams=tl.match.teams,
        innings=innings,
        delivery=delivery,
        score=prev.score if prev else 0,
        wickets=prev.wickets if prev else 0,
        legal=prev.legal_balls if prev else 0,
        striker=striker,
        non_striker=non_striker,
        next_in=next_in,
        free_hit=prev.next_free_hit if prev else False,
        target=inn.target if innings == 2 else None,
        plans=plans,
        vacancy=vacancy,
    )


# ----------------------------------------------------------------------------- forks

def check_plan(plan: list[str]) -> None:
    for b, n in Counter(plan).items():
        if n > QUOTA:
            raise Refused(f"{b} would bowl {n} overs; a bowler can bowl at most 4 overs in a T20.")
    for i in range(1, len(plan)):
        if plan[i] == plan[i - 1]:
            raise Refused(f"{plan[i]} would bowl overs {i} and {i + 1}: no bowler can bowl consecutive overs.")


def apply_actions(state: MatchState, actions: list[Action]) -> MatchState:
    """Return a copy of `state` with the forks applied, or raise Refused."""
    s = copy.deepcopy(state)
    for a in actions:
        n = a.innings or s.innings
        if n not in s.plans:
            raise Refused(f"There is no innings {n} in this match.")
        p = s.plans[n]
        first_open = s.legal // 6 + (1 if s.legal % 6 else 0) if n == s.innings else 0  # 0-based

        if isinstance(a, BowlOver):
            if a.bowler not in p.bowling_xi:
                raise Refused(f"{a.bowler} isn't in {p.bowling_team}'s XI.")
            k = a.over - 1
            if not 0 <= k < OVERS:
                raise Refused(f"Over {a.over} doesn't exist in a T20.")
            if n < s.innings or k < first_open:
                raise Refused(f"Over {a.over} has already started; pick a later over.")
            if p.plan[k] != a.bowler:
                future = [j for j in range(first_open, OVERS) if p.plan[j] == a.bowler and j != k]
                if future:
                    j = min(future, key=lambda j: abs(j - k))  # swap with their nearest future over
                    p.plan[j], p.plan[k] = p.plan[k], a.bowler
                else:
                    p.plan[k] = a.bowler
            check_plan(p.plan)

        elif isinstance(a, PromoteBatter):
            if a.batter not in p.order:
                raise Refused(f"{a.batter} isn't in {p.batting_team}'s XI.")
            start = s.next_in if n == s.innings else 2
            i = p.order.index(a.batter)
            if i < start:
                raise Refused(f"{a.batter} has already batted.")
            p.order.insert(start, p.order.pop(i))
    if s.vacancy:  # a wicket just fell: the next batter in the (possibly changed) order walks in
        setattr(s, s.vacancy, s.plans[s.innings].order[s.next_in])
        s.next_in += 1
        s.vacancy = None
    return s
