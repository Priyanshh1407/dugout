"""Captain's Call decision points: the moments the fan decides before the captain does.

- Bowler: at the start of each of overs 15-20, who bowls it? Options are everyone who could
  legally bowl it (4-over quota, not the previous over's bowler).
- Batter: at each wicket after over 6, who walks in? Options are the batters still to come;
  the state is taken with the new batter's slot vacant (state_at(after_wicket=True)).

No simulation here, so it's fast to test; build_grid() adds the odds for each option.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field

from app.data.models import MatchTimeline
from app.replay.grid import CALL_OVERS, PROMOTE_AFTER_OVER, batter_options, bowler_options
from app.sim.state import state_at


@dataclass
class DecisionPoint:
    innings: int
    over: int
    ball: int                 # delivery index the decision is made before
    kind: str                 # "bowler" | "batter"
    options: list[str]
    actual: str
    overs_bowled: dict[str, int] = field(default_factory=dict)  # completed overs per bowler
    previous_bowler: str | None = None


def find_decision_points(tl: MatchTimeline) -> list[DecisionPoint]:
    out: list[DecisionPoint] = []
    for inn in (1, 2):
        innings = tl.innings_no(inn)
        overs_played = {b.over for b in innings.balls}
        for S in CALL_OVERS:
            if S not in overs_played:
                continue
            st = state_at(tl, inn, over=S)
            plan = st.plans[inn].plan
            done = Counter(plan[: S - 1])
            opts = bowler_options(st, S, tl)
            actual = plan[S - 1]
            if actual not in opts:
                opts.append(actual)
            out.append(DecisionPoint(inn, S, st.delivery, "bowler", opts, actual, dict(done),
                                     plan[S - 2] if S > 1 else None))
        for d, ball in enumerate(innings.balls):
            if not any(w.counts for w in ball.dismissals) or ball.over <= PROMOTE_AFTER_OVER:
                continue
            if d + 1 >= len(innings.balls) or ball.wickets >= 10:
                continue
            st = state_at(tl, inn, delivery=d + 1, after_wicket=True)
            opts = batter_options(st)
            if len(opts) < 2:
                continue
            out.append(DecisionPoint(inn, st.over, d + 1, "batter", opts, opts[0]))
    return out
