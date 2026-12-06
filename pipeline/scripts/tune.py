"""Tune the form spread (sigma) WITHOUT touching the 2024 test set.

    fit on 2022 -> validate on 2023 chases -> pick sigma -> refit on 2022-23 (scripts/fit.py)

    python -m scripts.tune
"""

from __future__ import annotations

import copy
import time

import numpy as np
import pandas as pd

from app.sim.fit import fit_params
from scripts.backtest import backtest_timelines, load_timeline, logistic_prob  # noqa: F401
from scripts.build_match import DEMO_MATCH_ID, PROCESSED

SIGMAS = (0.0, 0.1, 0.2, 0.3, 0.4)
VAL_SAMPLE = 250


def main() -> None:
    d = pd.read_csv(PROCESSED / "corpus" / "deliveries.csv.gz", dtype={"match_id": str})
    d = d[d.match_id != DEMO_MATCH_ID]
    base = fit_params(d[d.date <= "2022-12-31"])
    print(f"tuning params fitted on {base.meta['matches']} matches from 2022")

    idx = pd.read_csv(PROCESSED / "corpus" / "matches.csv", dtype={"match_id": str})
    val = idx[(idx.date >= "2023-01-01") & (idx.date <= "2023-12-31") & (idx.match_id != DEMO_MATCH_ID)]
    val = val.sample(n=min(VAL_SAMPLE, len(val)), random_state=0)
    tls = [load_timeline(r.match_id, r.competition) for r in val.itertuples()]
    print(f"validating on {len(tls)} chases from 2023\n")

    zero = [0.0] * 5
    print(f"{'sigma':>6} {'brier0':>7} {'brier10':>7} {'brier15':>7} {'ll10':>6} {'mae10':>6} {'bias10':>7} {'cov':>6}")
    for sigma in SIGMAS:
        p = copy.deepcopy(base)
        p.form_sigma = sigma
        t = time.perf_counter()
        r = backtest_timelines(tls, zero, n=500, seed=0, params=p)
        s = [r.summary(o) for o in (1, 11, 16)]
        bias = np.mean([x.p50 - x.actual for x in r.at(11)])
        print(f"{sigma:>6.2f} {s[0]['brier_sim']:>7.4f} {s[1]['brier_sim']:>7.4f} {s[2]['brier_sim']:>7.4f} "
              f"{s[1]['logloss_sim']:>6.3f} {s[1]['mae_sim']:>6.1f} {bias:>7.1f} {r.coverage_80:>6.1%}"
              f"   ({time.perf_counter() - t:.0f}s)")


if __name__ == "__main__":
    main()
