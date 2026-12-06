"""The what-if space Dugout supports: decision points and the fork grid.

Everything here is computed offline and shipped as static JSON, so every fork is
instant in the app and the same question always gets the same answer.

- Bowling forks: from the start of every over 14-20 (both innings), any legal
  "X bowls over T" for T from that over to the 20th.
- Batting forks: at every wicket after over 6, any batter still to come walks in next.
- Captain's Call: the bowler choice at the start of overs 15-20, and the batter choice
  at every wicket after over 6. Each option's win probability is one of the forks above
  (or the baseline, for what really happened).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from app.data.models import MatchTimeline
from app.sim.engine import SimResult, load_params, simulate
from app.sim.state import BowlOver, MatchState, PromoteBatter, Refused, apply_actions, state_at

FORK_START_OVERS = range(14, 21)
CALL_OVERS = range(15, 21)
DEATH_OVERS = range(16, 21)
PROMOTE_AFTER_OVER = 6
CREDITED = {"bowled", "caught", "lbw", "stumped", "caught and bowled", "hit wicket"}

# Cricsheet uses initials for many players; the app shows full names.
DISPLAY = {
    "V Kohli": "Virat Kohli", "HH Pandya": "Hardik Pandya", "RG Sharma": "Rohit Sharma",
    "SA Yadav": "Suryakumar Yadav", "AR Patel": "Axar Patel", "KD Karthik": "Dinesh Karthik",
    "R Ashwin": "Ravichandran Ashwin", "B Kumar": "Bhuvneshwar Kumar",
}
# Extra ways fans refer to players (lower case). Surnames and first names are added automatically.
NICKNAMES = {
    "V Kohli": ["king kohli", "vk", "chiku", "kohli bhai", "virat bhai"],
    "RG Sharma": ["hitman", "ro", "rohit bhai"],
    "HH Pandya": ["kungfu pandya", "hardik bhai"],
    "KD Karthik": ["dk"],
    "SA Yadav": ["sky", "surya"],
    "B Kumar": ["bhuvi"],
    "R Ashwin": ["ash", "anna"],
    "AR Patel": ["bapu"],
    "Mohammed Shami": ["shami bhai"],
    "Arshdeep Singh": ["arsh"],
    "Mohammad Rizwan": ["rizwan bhai", "rizi", "riz"],
    "Babar Azam": ["babar bhai", "kaptaan"],
    "Shaheen Shah Afridi": ["shaheen afridi", "shaheen bhai"],
    "Haris Rauf": ["rauf bhai"],
    "Iftikhar Ahmed": ["ifti", "chacha", "iftikhar chacha"],
    "Mohammad Nawaz": ["nawaz bhai"],
    "Naseem Shah": ["naseem bhai"],
}


def display(name: str) -> str:
    return DISPLAY.get(name, name)


def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def ordinal(n: int) -> str:
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def aliases(name: str) -> list[str]:
    full = display(name)
    out = {full.lower(), name.lower()}
    parts = full.split()
    if len(parts) > 1:
        out.add(parts[-1].lower())
        if len(parts[0]) > 2:
            out.add(parts[0].lower())
    out.update(NICKNAMES.get(name, []))
    return sorted(out)


# ----------------------------------------------------------------------------- bowling figures

def bowler_figures(tl: MatchTimeline, innings: int, upto: int) -> dict[str, dict]:
    """Figures for every bowler from the first `upto` deliveries of an innings."""
    figs: dict[str, dict] = {}
    for b in tl.innings_no(innings).balls[:upto]:
        f = figs.setdefault(b.bowler, {"balls": 0, "runs": 0, "wickets": 0})
        f["balls"] += b.is_legal
        f["runs"] += b.runs_batter + b.extras.get("wides", 0) + b.extras.get("noballs", 0)
        f["wickets"] += sum(1 for w in b.dismissals if w.kind in CREDITED)
    for f in figs.values():
        f["overs"] = f"{f['balls'] // 6}.{f['balls'] % 6}"
        f["economy"] = round(f["runs"] * 6 / f["balls"], 2) if f["balls"] else None
    return figs


# ----------------------------------------------------------------------------- options

def bowler_options(st: MatchState, over: int, tl: MatchTimeline) -> list[str]:
    """Bowlers who could legally bowl `over` from state `st`: anyone who has bowled in
    this innings, plus part-timers with a bowling record in the fitted corpus."""
    p = st.plans[st.innings]
    bowled = {b.bowler for b in tl.innings_no(st.innings).balls[: st.delivery]}
    params = load_params()
    out = []
    for b in p.bowling_xi:
        if b not in bowled and b not in params.bowl and b not in p.plan:
            continue
        try:
            apply_actions(st, [BowlOver(bowler=b, over=over)])
        except Refused:
            continue
        out.append(b)
    return out


def batter_options(st: MatchState) -> list[str]:
    return list(st.plans[st.innings].order[st.next_in:])


# ----------------------------------------------------------------------------- grid

@dataclass
class Fork:
    id: str
    innings: int
    start: dict           # {"over": S, "delivery": d}
    actions: list[dict]
    kind: str             # "bowl" | "promote"
    label: str
    team: str             # the side making the decision
    baseline: str         # id of the baseline at the same start
    result: SimResult = field(repr=False, default=None)


def summarise(r: SimResult, innings: int) -> dict:
    pr = r.projection(innings)
    return {
        "win": {k: round(v, 4) for k, v in r.win_prob.items()},
        "tie": round(r.tie_prob, 4),
        "final": {"p10": pr.final_p10, "p50": pr.final_p50, "p90": pr.final_p90},
        "worm": [b.model_dump() for b in pr.worm],
    }


def build_grid(tl: MatchTimeline, n: int = 3000, seed: int = 11, progress=print):
    """Return (baselines, forks, decisions, reveals)."""
    baselines: dict[str, dict] = {}
    forks: list[Fork] = []
    decisions: list[dict] = []
    reveals: dict[str, dict] = {}

    for inn in (1, 2):
        innings = tl.innings_no(inn)
        bat, bowl = innings.batting_team, innings.bowling_team
        overs_played = {b.over for b in innings.balls}

        # ---- bowling forks from the start of overs 14-20
        for S in FORK_START_OVERS:
            if S not in overs_played:
                continue
            st = state_at(tl, inn, over=S)
            base_id = f"{inn}-o{S}-base"
            baselines[base_id] = {"innings": inn, "start": {"over": S, "delivery": st.delivery},
                                  **summarise(simulate(st, n=n, seed=seed), inn)}
            plan = st.plans[inn].plan
            for T in range(S, 21):
                if T not in overs_played:
                    continue
                for b in bowler_options(st, T, tl):
                    if b == plan[T - 1]:
                        continue
                    a = BowlOver(bowler=b, over=T)
                    r = simulate(st, [a], n=n, seed=seed)
                    if r.refused:
                        continue
                    forks.append(Fork(f"{inn}-o{S}-bowl-{T}-{slug(b)}", inn, {"over": S, "delivery": st.delivery},
                                      [a.model_dump(exclude_none=True)], "bowl",
                                      f"{display(b)} bowls the {ordinal(T)}", bowl, base_id, r))

            # ---- Captain's Call: who bowls over S?
            if S in CALL_OVERS:
                figs = bowler_figures(tl, inn, st.delivery)
                actual = plan[S - 1]
                opts = bowler_options(st, S, tl)
                if actual not in opts:
                    opts.append(actual)
                did = f"{inn}-o{S}-bowler"
                decisions.append({
                    "id": did, "kind": "bowler", "innings": inn, "over": S, "delivery": st.delivery,
                    "team": bowl, "question": f"Who bowls the {ordinal(S)} over?",
                    "options": [{"name": b, "display": display(b),
                                 "overs_left": 4 - figs.get(b, {}).get("balls", 0) // 6,
                                 **({k: figs[b][k] for k in ("overs", "runs", "wickets", "economy")} if b in figs else
                                    {"overs": "0.0", "runs": 0, "wickets": 0, "economy": None})}
                                for b in sorted(opts, key=lambda b: (-figs.get(b, {}).get("balls", 0), display(b)))],
                })
                reveals[did] = {"actual": actual, "options": {
                    b: (base_id if b == actual else f"{inn}-o{S}-bowl-{S}-{slug(b)}") for b in opts}}

        # ---- batting forks + Captain's Call at every wicket after over 6
        for d, ball in enumerate(innings.balls):
            if not any(w.counts for w in ball.dismissals) or ball.over <= PROMOTE_AFTER_OVER:
                continue
            if d + 1 >= len(innings.balls) or ball.wickets >= 10:
                continue  # innings over: nobody walks in
            st = state_at(tl, inn, delivery=d + 1, after_wicket=True)
            opts = batter_options(st)
            if len(opts) < 2:
                continue
            base_id = f"{inn}-d{d + 1}-base"
            baselines[base_id] = {"innings": inn, "start": {"over": st.over, "delivery": d + 1},
                                  **summarise(simulate(st, n=n, seed=seed), inn)}
            actual = opts[0]
            for b in opts[1:]:
                a = PromoteBatter(batter=b)
                r = simulate(st, [a], n=n, seed=seed)
                forks.append(Fork(f"{inn}-d{d + 1}-promote-{slug(b)}", inn, {"over": st.over, "delivery": d + 1},
                                  [a.model_dump(exclude_none=True)], "promote",
                                  f"{display(b)} walks in next", bat, base_id, r))
            out = next(w.player_out for w in ball.dismissals if w.counts)
            did = f"{inn}-d{d + 1}-batter"
            decisions.append({
                "id": did, "kind": "batter", "innings": inn, "over": st.over, "delivery": d + 1,
                "team": bat, "question": f"{display(out)} is out. Who walks in?",
                "options": [{"name": b, "display": display(b), "slot": st.next_in + 1 + i} for i, b in enumerate(opts)],
            })
            reveals[did] = {"actual": actual, "options": {
                b: (base_id if b == actual else f"{inn}-d{d + 1}-promote-{slug(b)}") for b in opts}}
        progress(f"  innings {inn}: {len(forks)} forks so far")
    return baselines, forks, decisions, reveals
