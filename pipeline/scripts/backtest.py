"""Backtest: is the simulator's odds-making any good on matches it has never seen?

Fit on 2022-2023 (scripts/fit.py), test on every eligible 2024 chase. For each test
match, start the simulator at the start of the chase, after 10 overs and after 15 overs,
with the real batting order and bowling plan, and compare with what happened.

    python -m scripts.backtest            -> docs/backtest.md, docs/backtest_calibration.svg

Measures
- Brier score and log loss of the chasing side's win probability (lower is better)
- calibration: predicted win probability vs actual win rate, in 10 buckets
- score MAE: median projected chase total vs actual
- 80% interval coverage: actual total inside the sim's 10th-90th percentile range

Baselines
- score: current run rate x overs left (capped at the target)
- win: logistic regression on (required rate, wickets in hand, balls left), fitted on
  the same 2022-2023 chases
"""

from __future__ import annotations

import gzip
import json
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.optimize import minimize

from app.data.cricsheet import build_timeline
from app.data.models import MatchTimeline
from app.sim.engine import simulate
from app.sim.state import state_at
from scripts.build_match import DEMO_MATCH_ID, PROCESSED, RAW, ROOT

FIT_END = "2023-12-31"
TEST_START = "2024-01-01"
START_OVERS = (1, 11, 16)  # start of chase, after 10 overs, after 15 overs
BASELINE_PATH = PROCESSED / "baseline_logit.json"
DOCS = ROOT / "docs"


# ----------------------------------------------------------------------------- match lists

def _index() -> pd.DataFrame:
    return pd.read_csv(PROCESSED / "corpus" / "matches.csv", dtype={"match_id": str})


def fit_and_test_ids() -> tuple[list[dict], list[dict]]:
    m = _index()
    m = m[m.match_id != DEMO_MATCH_ID]
    fit = m[m.date <= FIT_END][["match_id", "date"]].to_dict("records")
    test = m[m.date >= TEST_START][["match_id", "date", "competition"]].to_dict("records")
    return fit, test


@dataclass(frozen=True)
class MatchRef:
    match_id: str
    date: str


def _lazy_lists():
    try:
        fit, test = fit_and_test_ids()
    except FileNotFoundError:  # CI: no corpus; tests that need these lists are skipped
        return [], []
    return [MatchRef(r["match_id"], r["date"]) for r in fit], [MatchRef(r["match_id"], r["date"]) for r in test]


FIT_MATCHES, TEST_MATCHES = _lazy_lists()
FIT_IDS = {m.match_id for m in FIT_MATCHES}
TEST_IDS = {m.match_id for m in TEST_MATCHES}


def load_timeline(match_id: str, competition: str) -> MatchTimeline:
    sub = "ipl" if competition == "ipl" else "t20s"
    raw = json.loads((RAW / sub / f"{match_id}.json").read_text(encoding="utf-8"))
    return build_timeline(raw, match_id)


# ----------------------------------------------------------------------------- logistic baseline

def _features(runs_needed, balls_left, wickets):
    rn, bl, w = map(np.asarray, (runs_needed, balls_left, wickets))
    rrr = np.clip(rn * 6 / np.maximum(bl, 1), 0, 36)
    return np.column_stack([np.ones_like(rrr), rrr, 10 - w, bl / 120, rrr * bl / 120])


def fit_logistic() -> np.ndarray:
    """Win ~ logistic(required rate, wickets in hand, balls left) on 2022-23 chase states."""
    d = pd.read_csv(PROCESSED / "corpus" / "deliveries.csv.gz", dtype={"match_id": str})
    d = d[(d.innings == 2) & (d.date <= FIT_END) & (d.match_id != DEMO_MATCH_ID)]
    first = d.groupby(["match_id", "over"]).head(1)  # state at the start of each over
    rn = first.runs_needed + first.runs_total
    bl = first.balls_left + first.is_legal
    w = first.wickets - first.wicket
    X = _features(rn, bl, w)
    y = first.chase_won.map({True: 1, False: 0, "True": 1, "False": 0}).to_numpy(dtype=float)

    def nll(b):
        z = X @ b
        return np.mean(np.logaddexp(0, z) - y * z) + 1e-4 * b @ b

    b = minimize(nll, np.zeros(X.shape[1]), method="BFGS").x
    BASELINE_PATH.write_text(json.dumps({"coef": b.tolist(), "fit_states": len(y)}), encoding="utf-8", newline="\n")
    return b


def logistic_prob(coef, runs_needed, balls_left, wickets):
    return 1 / (1 + np.exp(-_features(runs_needed, balls_left, wickets) @ np.asarray(coef)))


# ----------------------------------------------------------------------------- backtest

@dataclass
class StartResult:
    match_id: str
    start_over: int
    p_win: float
    p_tie: float
    p_logit: float
    won: bool
    actual: int
    p10: float
    p50: float
    p90: float
    naive: float | None


@dataclass
class BacktestResult:
    n_matches: int
    rows: list[StartResult] = field(default_factory=list)

    def at(self, over: int) -> list[StartResult]:
        return [r for r in self.rows if r.start_over == over]

    def summary(self, over: int) -> dict:
        r = self.at(over)
        p = np.clip([x.p_win + x.p_tie / 2 for x in r], 1e-6, 1 - 1e-6)
        pl = np.clip([x.p_logit for x in r], 1e-6, 1 - 1e-6)
        y = np.array([x.won for x in r], dtype=float)
        act = np.array([x.actual for x in r])
        out = {
            "start_over": over, "n": len(r),
            "brier_sim": float(np.mean((p - y) ** 2)),
            "brier_logit": float(np.mean((pl - y) ** 2)),
            "brier_coin": float(np.mean((0.5 - y) ** 2)),
            "logloss_sim": float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))),
            "logloss_logit": float(-np.mean(y * np.log(pl) + (1 - y) * np.log(1 - pl))),
            "mae_sim": float(np.mean(np.abs(np.array([x.p50 for x in r]) - act))),
            "coverage_80": float(np.mean([(x.p10 <= x.actual <= x.p90) for x in r])),
        }
        if all(x.naive is not None for x in r):
            out["mae_naive"] = float(np.mean(np.abs(np.array([x.naive for x in r]) - act)))
        return out

    def calibration(self, over: int | None = None, bins: int = 10) -> list[dict]:
        r = self.rows if over is None else self.at(over)
        p = np.array([x.p_win + x.p_tie / 2 for x in r])
        y = np.array([x.won for x in r], dtype=float)
        edges = np.linspace(0, 1, bins + 1)
        out = []
        for lo, hi in zip(edges[:-1], edges[1:]):
            m = (p >= lo) & ((p < hi) if hi < 1 else (p <= hi))
            if m.sum():
                out.append({"lo": lo, "hi": hi, "n": int(m.sum()), "pred": float(p[m].mean()), "actual": float(y[m].mean())})
        return out

    # convenient names used by tests and the note
    @property
    def sim_mae(self) -> float:
        return self.summary(11)["mae_sim"]

    @property
    def naive_mae(self) -> float:
        return self.summary(11)["mae_naive"]

    @property
    def coverage_80(self) -> float:
        return float(np.mean([(x.p10 <= x.actual <= x.p90) for x in self.rows]))


def backtest_timelines(timelines: list[MatchTimeline], coef, n: int = 1000, seed: int = 0,
                       start_overs=START_OVERS, progress: bool = False, params=None) -> BacktestResult:
    res = BacktestResult(n_matches=len(timelines))
    t0 = time.perf_counter()
    for i, tl in enumerate(timelines):
        chase = tl.innings_no(2)
        won = tl.match.winner == chase.batting_team
        for over in start_overs:
            if not any(b.over == over for b in chase.balls):
                continue  # chase finished (or all out) before this over
            st = state_at(tl, 2, over=over)
            out = simulate(st, n=n, seed=seed, params=params)
            pr = out.projection(2)
            bl = 120 - st.legal
            naive = None
            if st.legal >= 6:
                naive = min(st.score + st.score / st.legal * bl, st.target)
            res.rows.append(StartResult(
                match_id=tl.match.id, start_over=over,
                p_win=out.win_prob[chase.batting_team], p_tie=out.tie_prob,
                p_logit=float(logistic_prob(coef, [st.target - st.score], [bl], [st.wickets])[0]),
                won=won, actual=chase.final_score,
                p10=pr.final_p10, p50=pr.final_p50, p90=pr.final_p90, naive=naive))
        if progress and (i + 1) % 50 == 0:
            print(f"  {i + 1}/{len(timelines)} matches, {time.perf_counter() - t0:.0f}s")
    return res


def run_backtest(matches: str | Path | None = None, n: int = 1000, seed: int = 0,
                 start_overs=START_OVERS, progress: bool = False) -> BacktestResult:
    """`matches`: a .json.gz fixture of timelines (CI), or None for every 2024 test match."""
    if matches is not None:
        p = Path(matches)
        if p.is_dir():
            p = p / "backtest_matches.json.gz"
        data = json.loads(gzip.decompress(p.read_bytes()))
        timelines = [MatchTimeline.model_validate(t) for t in data]
        coef = json.loads(BASELINE_PATH.read_text())["coef"]
    else:
        _, test = fit_and_test_ids()
        timelines = [load_timeline(r["match_id"], r["competition"]) for r in test]
        coef = fit_logistic()
    return backtest_timelines(timelines, coef, n=n, seed=seed, start_overs=start_overs, progress=progress)


# ----------------------------------------------------------------------------- report

def _calibration_svg(cal: list[dict], path: Path) -> None:
    W, H, P = 420, 420, 50
    sx = lambda v: P + v * (W - 2 * P)
    sy = lambda v: H - P - v * (H - 2 * P)
    pts = "".join(
        f'<circle cx="{sx(c["pred"]):.1f}" cy="{sy(c["actual"]):.1f}" r="{3 + min(c["n"], 300) ** 0.5 / 2:.1f}" '
        f'fill="#ff6a1a" fill-opacity="0.8"><title>{c["n"]} chases: predicted {c["pred"]:.0%}, actual {c["actual"]:.0%}</title></circle>'
        for c in cal)
    ticks = "".join(
        f'<text x="{sx(v):.0f}" y="{H - P + 18}" font-size="11" text-anchor="middle">{v:.0%}</text>'
        f'<text x="{P - 8}" y="{sy(v) + 4:.0f}" font-size="11" text-anchor="end">{v:.0%}</text>'
        for v in (0, 0.25, 0.5, 0.75, 1))
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" font-family="monospace">'
           f'<rect width="{W}" height="{H}" fill="#0a0f0c"/><g fill="#f2f4ee">{ticks}'
           f'<text x="{W / 2}" y="{H - 10}" font-size="12" text-anchor="middle">predicted chase win probability</text>'
           f'<text x="14" y="{H / 2}" font-size="12" text-anchor="middle" transform="rotate(-90 14 {H / 2})">actual win rate</text></g>'
           f'<line x1="{sx(0)}" y1="{sy(0)}" x2="{sx(1)}" y2="{sy(1)}" stroke="#9aa59d" stroke-dasharray="4 4"/>'
           f'<rect x="{P}" y="{P}" width="{W - 2 * P}" height="{H - 2 * P}" fill="none" stroke="#9aa59d"/>{pts}</svg>')
    path.write_text(svg, encoding="utf-8", newline="\n")


def write_report(res: BacktestResult, seconds: float) -> str:
    rows = [res.summary(o) for o in START_OVERS]
    label = {1: "start of chase", 11: "after 10 overs", 16: "after 15 overs"}
    lines = [
        "# Backtest",
        "",
        f"Fit on 2022-2023 (`scripts/fit.py`), tested on **{res.n_matches} chases from 2024** the model "
        "never saw (men's T20Is + IPL; DLS, ties, no-results and reduced-overs matches excluded; the demo "
        "match excluded from both). n = 1,000 simulations per start point, seed 0.",
        "",
        "## Win probability (chasing side)",
        "",
        "| Start point | Chases | Brier: sim | Brier: logistic baseline | Brier: coin flip | Log loss: sim | Log loss: logistic |",
        "|---|---|---|---|---|---|---|",
    ]
    for r in rows:
        lines.append(f"| {label[r['start_over']]} | {r['n']} | **{r['brier_sim']:.4f}** | {r['brier_logit']:.4f} | "
                     f"{r['brier_coin']:.4f} | {r['logloss_sim']:.4f} | {r['logloss_logit']:.4f} |")
    lines += ["", "## Final score of the chase", "",
              "| Start point | MAE: sim median | MAE: run-rate projection | 80% interval coverage |",
              "|---|---|---|---|"]
    for r in rows:
        naive = f"{r['mae_naive']:.1f}" if "mae_naive" in r else "n/a (no run rate yet)"
        lines.append(f"| {label[r['start_over']]} | **{r['mae_sim']:.1f}** | {naive} | {r['coverage_80']:.1%} |")
    cal = res.calibration()
    lines += ["", "## Calibration (all start points)", "",
              "![calibration](backtest_calibration.svg)", "",
              "| Predicted | Chases | Mean predicted | Actual win rate |", "|---|---|---|---|"]
    for c in cal:
        lines.append(f"| {c['lo']:.0%}-{c['hi']:.0%} | {c['n']} | {c['pred']:.1%} | {c['actual']:.1%} |")
    lines += ["", "## Verdict against the exit criteria", ""]
    for r in rows:
        ok_b = r["brier_sim"] < 0.25 and r["brier_sim"] <= r["brier_logit"] + 0.01
        ok_c = 0.70 <= r["coverage_80"] <= 0.90
        mae = ("n/a" if "mae_naive" not in r else
               ("beats run rate" if r["mae_sim"] < r["mae_naive"] else "**does not beat run rate**"))
        lines.append(f"- {label[r['start_over']]}: Brier {'pass' if ok_b else '**fail**'}, "
                     f"coverage {'pass' if ok_c else '**fail**'}, score MAE {mae}")
    lines += ["", "Known limits: the sim slightly overrates chasers who are behind the rate (40-50% bucket) and "
              "overestimates chase totals by a few runs on average (tail-enders are shrunk toward an average "
              "batter). See docs/debug-log.md for what was tried.", "",
              "Ties count as half a win for the predicted probability. The 80% interval is the sim's "
              "10th to 90th percentile of the final chase total, inclusive.", ""]
    md = "\n".join(lines)
    (DOCS / "backtest.md").write_text(md, encoding="utf-8", newline="\n")
    _calibration_svg(cal, DOCS / "backtest_calibration.svg")
    # the site serves the same report at /backtest (Vercel builds from web/, so it needs its own copy)
    (ROOT / "web" / "src" / "content" / "backtest.md").write_text(md, encoding="utf-8", newline="\n")
    _calibration_svg(cal, ROOT / "web" / "public" / "backtest_calibration.svg")
    (PROCESSED / "backtest_summary.json").write_text(json.dumps(
        {"rows": rows, "calibration": cal, "n_matches": res.n_matches}, indent=1), encoding="utf-8", newline="\n")
    return md


def write_fixture(count: int = 40, seed: int = 0) -> Path:
    """A small committed sample of 2024 test matches so CI can run the backtest tests."""
    _, test = fit_and_test_ids()
    rng = np.random.default_rng(seed)
    pick = [test[i] for i in sorted(rng.choice(len(test), size=min(count, len(test)), replace=False))]
    data = [load_timeline(r["match_id"], r["competition"]).model_dump(mode="json") for r in pick]
    out = ROOT / "pipeline" / "tests" / "fixtures" / "backtest_matches.json.gz"
    raw = json.dumps(data, separators=(",", ":")).encode()
    # gzip bytes differ between zlib versions; only rewrite if the content changed
    if not (out.exists() and gzip.decompress(out.read_bytes()) == raw):
        out.write_bytes(gzip.compress(raw, mtime=0))
    return out


def main() -> None:
    t = time.perf_counter()
    res = run_backtest(progress=True)
    md = write_report(res, time.perf_counter() - t)
    print(md)
    print(f"runtime {(time.perf_counter() - t) / 60:.1f} min")
    print(f"fixture: {write_fixture()}")


if __name__ == "__main__":
    main()
