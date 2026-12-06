"""Vectorised ball-by-ball Monte Carlo.

All `n` simulated matches advance together, one delivery per loop step: the state is a
set of arrays of shape (n,), and each step draws one outcome per run from an (n × 9)
probability table. Loops are over deliveries only, never over runs.

Common random numbers: the uniforms that drive every outcome are drawn once from `seed`,
in a fixed (run, innings, delivery) layout. A baseline and a fork with the same seed see
the same "luck", so their difference is the decision, not noise.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import numpy as np
from pydantic import BaseModel

from .fit import Params
from .outcomes import IS_LEGAL, K, NOBALL, ODD_RUN, PRESSURE_OUTCOMES, RUNS, WIDE, WKT, DOT, phase_index
from .state import OVERS, Action, BowlOver, InningsPlan, MatchState, PromoteBatter, Refused, apply_actions

MAXD = 200  # max deliveries simulated per innings (120 legal + extras; never reached in practice)
PARAMS_PATH = Path(__file__).resolve().parents[3] / "data" / "processed" / "params.json"

__all__ = ["simulate", "SimResult", "BowlOver", "PromoteBatter", "Refused", "load_params"]


@lru_cache(maxsize=1)
def load_params(path: str = str(PARAMS_PATH)) -> Params:
    return Params.load(Path(path))


# ----------------------------------------------------------------------------- results

class Band(BaseModel):
    over: int
    p10: float
    p50: float
    p90: float


class InningsProjection(BaseModel):
    innings: int
    batting_team: str
    final_p10: float
    final_p50: float
    final_p90: float
    final_mean: float
    wickets_p50: float
    worm: list[Band]  # cumulative score at the end of each remaining over


class SimResult(BaseModel):
    n: int = 0
    seed: int = 0
    refused: bool = False
    reason: str | None = None
    win_prob: dict[str, float] = {}
    tie_prob: float = 0.0
    projections: list[InningsProjection] = []

    def projection(self, innings: int) -> InningsProjection:
        return next(p for p in self.projections if p.innings == innings)


# ----------------------------------------------------------------------------- engine

def _cdf_tables(params: Params, plan: InningsPlan):
    base = np.array([params.base[p] for p in ("powerplay", "middle", "death")])
    ones = [1.0] * K
    bat = np.array([params.bat.get(b, ones) for b in plan.order] + [ones])  # +1 guard row
    bowl = np.array([params.bowl.get(b, ones) for b in plan.plan])  # one row per over
    return base, bat, bowl


def _runs_sampler(dist: dict[int, float]):
    runs = np.array(sorted(dist))
    cdf = np.cumsum([dist[r] for r in runs])
    cdf /= cdf[-1]
    return runs, cdf


SCORING = [1, 2, 3, 4, 5]  # outcome indices for 1, 2, 3, 4, 6


def _run_innings(params: Params, plan: InningsPlan, n: int, U: np.ndarray, V: np.ndarray, *,
                 score, wickets, legal, striker, non_striker, next_in, free_hit, target,
                 form: np.ndarray | None = None, forced: dict | None = None, trace: list | None = None):
    """Simulate one innings to its end for n runs. Returns (score, wickets, legal, over_scores).

    `form` (n,): each simulated innings gets a batting-form factor exp(sigma * z). A good
    day scales run-scoring up and wickets down; a bad day the reverse. Without it every
    run assumes players perform exactly at their averages, and the odds come out too sure.
    """
    base, bat, bowl = _cdf_tables(params, plan)
    f_form = None if form is None or params.form_sigma == 0 else np.exp(params.form_sigma * form)
    wd_runs, wd_cdf = _runs_sampler(params.wide_runs)
    nb_runs, nb_cdf = _runs_sampler(params.nb_runs)
    order_len = len(plan.order)

    score = np.full(n, score, dtype=np.int64) if np.isscalar(score) else score.astype(np.int64)
    wk = np.full(n, wickets, dtype=np.int64)
    lg = np.full(n, legal, dtype=np.int64)
    s = np.full(n, striker, dtype=np.int64)
    ns = np.full(n, non_striker, dtype=np.int64)
    nxt = np.full(n, next_in, dtype=np.int64)
    fh = np.full(n, free_hit, dtype=bool)
    tgt = None if target is None else (np.full(n, target) if np.isscalar(target) else target)
    over_scores = np.full((n, OVERS), np.nan)
    done = (wk >= 10) | (lg >= OVERS * 6) | (False if tgt is None else score >= tgt)
    rows = np.arange(n)

    for t in range(MAXD):
        if done.all():
            break
        act = ~done
        o = np.minimum(lg // 6, OVERS - 1)
        if forced is None:
            p = base[phase_index(o)] * bat[s] * bowl[o]
            if tgt is not None:
                bl = OVERS * 6 - lg
                rrr = np.where(bl > 0, (tgt - score) * 6 / np.maximum(bl, 1), 0)
                crr = np.where(lg >= 6, score * 6 / np.maximum(lg, 1), rrr)
                p[:, PRESSURE_OUTCOMES] *= np.exp(params.beta * np.clip(rrr - crr, -6, 6))[:, None]
            if f_form is not None:
                p[:, SCORING] *= f_form[:, None]
                p[:, WKT] /= f_form
            p[fh, DOT] += p[fh, WKT]   # free hit: no wicket (run-outs aren't modelled)
            p[fh, WKT] = 0
            cdf = np.cumsum(p, axis=1)
            k = (U[:, t, None] * cdf[:, -1:] > cdf).sum(1)
            runs = RUNS[k].copy()
            wdm, nbm = k == WIDE, k == NOBALL
            runs[wdm] = wd_runs[np.searchsorted(wd_cdf, V[wdm, t])]
            runs[nbm] = nb_runs[np.searchsorted(nb_cdf, V[nbm, t])]
            # batters cross on odd runs actually run (for wides/no-balls: runs beyond the 1 extra)
            ran_odd = np.where(wdm | nbm, (runs - 1) % 2 == 1, ODD_RUN[k])
            out_is_striker = np.ones(n, dtype=bool)
            counts = k == WKT
        else:
            f = forced
            k = np.array([f["k"][t]])
            runs = np.array([f["runs"][t]])
            ran_odd = np.array([f["ran"][t] % 2 == 1])
            out_is_striker = np.array([f["out_striker"][t]])
            counts = np.array([f["wkt_counts"][t]])

        legal_ball = IS_LEGAL[k] & act
        wicket = (np.array([f["any_out"][t]]) if forced is not None else (k == WKT)) & act
        score = score + np.where(act, runs, 0)
        lg = lg + legal_ball
        wk = wk + (wicket & counts)

        swap = act & ran_odd
        s, ns = np.where(swap, ns, s), np.where(swap, s, ns)
        # dismissed batter (striker in the sim) is replaced by the next in, at the same end
        out_s = wicket & out_is_striker
        out_ns = wicket & ~out_is_striker
        s = np.where(out_s, nxt, s)
        ns = np.where(out_ns, nxt, ns)
        nxt = nxt + wicket

        eoo = legal_ball & (lg % 6 == 0)
        over_scores[rows[eoo], lg[eoo] // 6 - 1] = score[eoo]
        s, ns = np.where(eoo, ns, s), np.where(eoo, s, ns)
        if forced is not None and wicket[0] and f["new_on_strike"][t] is not None:
            # Replay only: which end the new batter starts at depends on crossing and
            # run-out ends, which the sim doesn't model; take it from the data.
            if f["new_on_strike"][t] != (s[0] == nxt[0] - 1):
                s, ns = ns, s

        fh = np.where(act, (k == NOBALL) | (fh & (k == WIDE)), fh)
        done = done | (wk >= 10) | (nxt > order_len) | (lg >= OVERS * 6)
        if tgt is not None:
            done |= score >= tgt
        if trace is not None:
            trace.append((int(score[0]), int(wk[0]), int(lg[0]), int(s[0]), int(ns[0])))
        if forced is not None and t + 1 >= len(forced["k"]):
            break

    # Overs not completed: carry the final score forward (for the worm).
    last = np.minimum((lg + 5) // 6, OVERS) - 1
    miss = np.isnan(over_scores[rows, np.maximum(last, 0)])
    over_scores[rows[miss], np.maximum(last[miss], 0)] = score[miss]
    for j in range(1, OVERS):
        col = over_scores[:, j]
        over_scores[:, j] = np.where(np.isnan(col) & (j > last), over_scores[:, j - 1], col)
    return score, wk, lg, over_scores


def _projection(innings: int, team: str, final, wk, over_scores, from_over: int) -> InningsProjection:
    q = lambda a, p: float(np.percentile(a, p))
    worm = []
    for j in range(from_over, OVERS):
        col = over_scores[:, j]
        col = col[~np.isnan(col)]
        if len(col):
            worm.append(Band(over=j + 1, p10=q(col, 10), p50=q(col, 50), p90=q(col, 90)))
    return InningsProjection(innings=innings, batting_team=team, final_p10=q(final, 10),
                             final_p50=q(final, 50), final_p90=q(final, 90),
                             final_mean=round(float(np.mean(final)), 4),
                             wickets_p50=q(wk, 50), worm=worm)


def simulate(state: MatchState, actions: list[Action] | None = None, n: int = 5000, seed: int = 42,
             params: Params | None = None, forced: dict | None = None, trace: list | None = None
             ) -> SimResult:
    """Simulate from `state` to the end of the match.

    Same seed -> same uniforms -> a baseline and a fork see identical luck.
    `forced` (replay mode, n=1) feeds real outcomes through the same state machine.
    """
    params = params or load_params()
    try:
        st = apply_actions(state, actions or [])
    except Refused as e:
        return SimResult(n=n, seed=seed, refused=True, reason=str(e))

    rng = np.random.default_rng(seed)
    U = rng.random((n, 2, MAXD))
    V = rng.random((n, 2, MAXD))
    Z = rng.standard_normal((n, 2))  # per-innings form; part of the common random numbers

    p_now = st.plans[st.innings]
    order = p_now.order
    res = _run_innings(params, p_now, n, U[:, st.innings - 1], V[:, st.innings - 1],
                       score=st.score, wickets=st.wickets, legal=st.legal,
                       striker=order.index(st.striker), non_striker=order.index(st.non_striker),
                       next_in=st.next_in, free_hit=st.free_hit, target=st.target,
                       form=Z[:, st.innings - 1], forced=forced, trace=trace)
    projections = [_projection(st.innings, p_now.batting_team, res[0], res[1], res[3], st.legal // 6)]

    if st.innings == 1:
        first = res[0]
        p2 = st.plans[2]
        r2 = _run_innings(params, p2, n, U[:, 1], V[:, 1], score=0, wickets=0, legal=0,
                          striker=0, non_striker=1, next_in=2, free_hit=False, target=first + 1,
                          form=Z[:, 1])
        projections.append(_projection(2, p2.batting_team, r2[0], r2[1], r2[3], 0))
        chase, target = r2[0], first + 1
        chaser, setter = p2.batting_team, p_now.batting_team
    else:
        chase, target = res[0], np.full(n, st.target)
        chaser, setter = p_now.batting_team, st.plans[1].batting_team

    won = chase >= target
    tie = chase == target - 1
    p_win = float(won.mean())
    p_tie = float(tie.mean())
    return SimResult(n=n, seed=seed, win_prob={chaser: p_win, setter: 1.0 - p_win - p_tie},
                     tie_prob=p_tie, projections=projections)
