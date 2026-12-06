# Debug log

Write an entry the moment you get stuck, not afterwards.

```
### YYYY-MM-DD — <one-line symptom>
Phase: <n>
What I saw: <exact error, number or screenshot>
First guess: <what I thought was wrong>
What it actually was: <root cause>
How I found it: <the test, plot or print that showed it>
Fix: <change + commit hash>
Test added so it can't come back: <test name>
```

---

### 2026-12-06 — Free hit "disappeared" after a wide in the demo match's last over
Phase: 1
What I saw: 20th over of India's chase: no-ball (Kohli six), then a wide, then Kohli bowled but not out with 3 byes. A naive "the ball after a no-ball is a free hit" rule marks the wide as the free hit and the byes ball as a normal ball, so the bowled dismissal looks like it should have counted.
First guess: Cricsheet was missing a wicket on that ball.
What it actually was: the free hit carries over any wide or no-ball and is used up only by a legal delivery. The data was right; the rule was incomplete.
How I found it: printed the last over ball by ball with free_hit / next_free_hit flags.
Fix: free-hit state machine in `app/data/cricsheet.py` (`free_hit` stays on after a wide on a free hit).
Test added so it can't come back: `test_free_hit_wide_carryover_synthetic`, `test_nawaz_bowled_the_last_over_with_a_free_hit`.

### 2026-12-06 — First backtest: the simulator is overconfident
Phase: 3
What I saw: first full 2024 backtest (634 chases, sigma = 0): 80% interval coverage 64.7% / 67.4% / 74.3% (start / after 10 / after 15 overs), below the 70% bar. Calibration too extreme: "<10%" predictions averaged 1.8% but chasers won 8.2%; ">90%" averaged 97.8% vs 92.2% actual. Score MAE after 10 overs 13.7 vs 13.4 for the naive run-rate projection. Brier was fine (0.178 / 0.117 / 0.092, within 0.005 of the logistic baseline, better at the start of the chase).
First guess: too little per-ball noise.
What it actually was: every simulated innings assumed each player performs exactly at their long-run average. Real innings have good and bad days for the whole batting side, so real outcomes spread wider than the sim's. (This is the plan's predicted "most likely first result".)
How I found it: the coverage numbers + the calibration table in docs/backtest.md.
Fix: a per-simulated-innings form factor exp(sigma·z), z ~ N(0,1), that scales run-scoring outcomes up and wickets down (or the reverse). z is part of the common random numbers, so forks still share luck with the baseline. **Tuned without touching 2024:** params fitted on 2022 only, validated on 250 chases from 2023 (scripts/tune.py):

| sigma | Brier start / 10 / 15 | log loss @10 | coverage |
|---|---|---|---|
| 0.0 | 0.1923 / 0.1183 / 0.0892 | 0.375 | 68.4% |
| 0.1 | 0.1892 / 0.1181 / 0.0889 | 0.380 | 70.0% |
| 0.2 | 0.1831 / 0.1181 / 0.0894 | 0.379 | 75.0% |
| **0.3** | **0.1802 / 0.1170 / 0.0894** | **0.365** | **79.9%** |
| 0.4 | 0.1784 / 0.1181 / 0.0911 | 0.367 | 84.6% |

Chose sigma = 0.3 (coverage closest to 80%, best log loss after 10 overs). Then refit on 2022-23 and ran the 2024 test set once (results in docs/backtest.md).
Also tried: hierarchical shrinkage of batters toward their experience tier (<100 / 100-500 / 500+ balls) to fix a +4.9-run overestimate of chase totals (likely tail-enders shrunk to "average"). On validation it cut bias to +3.1 and MAE 12.5 → 12.2 but worsened the win odds (Brier at start 0.1802 → 0.1862, log loss 0.365 → 0.371). The odds are what the product shows, so I kept the flat prior; tiers are an option, off by default (`BAT_TIERS`).
After (2024 test set, run once): coverage 80.1% / 76.3% / 82.1%; Brier 0.1664 / 0.1147 / 0.0906 vs logistic 0.1824 / 0.1116 / 0.0871 (better at the start of the chase, within 0.0035 later); calibration's top bucket 96.7% predicted vs 96.8% actual. Score MAE after 15 overs 8.6 vs 9.3 (beats the run rate); after 10 overs 13.6 vs 13.4: **a miss I'm documenting, not hiding**.
Test added so it can't come back: `test_interval_coverage_is_calibrated`, `test_beats_run_rate_projection_after_15_overs`, `test_brier_beats_coin_and_is_close_to_logistic` (slow, committed 40-match 2024 sample), `test_full_run_score_mae_known_miss_is_pinned` (fast, committed full-run summary), `test_form_spread_widens_the_range`.

### 2026-12-06 — Chase "pressure" parameter fits to exactly zero
Phase: 2
What I saw: the grid search for beta (boundary + wicket odds scale with exp(beta × (required rate − current rate))) picked beta = 0.0. Log loss was identical to 5 decimals across two different definitions of the pressure feature, which looked like a bug.
First guess: the pressure feature was all zeros or NaN (a pandas/NaN bug).
What it actually was: no bug. The feature ranges over −6..6 as expected; any beta ≠ 0 makes log loss *worse* (base-rates-only: 1.590 at beta 0 → 1.604 at 0.1 → 1.718 at 0.3). A 2-D search with separate boundary and wicket coefficients gave the best gain of 0.03% (1.54554 → 1.54512), which is noise. Phase-specific rates (death overs already have more boundaries and wickets) and player multipliers already explain the "pressure" behaviour.
How I found it: printed the feature's min/max/NaN count, then recomputed the loss for beta in {0, 0.1, 0.3} by hand on base rates alone.
Fix: keep beta as a fitted parameter (it is 0 for this corpus) and don't add the 2-D version. Decision recorded here rather than adding complexity the data doesn't support.
Test added so it can't come back: `test_fitted_rates_are_sensible` (death overs have more boundaries than middle overs).

### 2026-12-06 — CI red on the first push: `Cannot find name 'LayoutProps'`
Phase: 0
What I saw: `tsc --noEmit` passed locally but failed in GitHub Actions with TS2304 in `src/app/layout.tsx`.
First guess: a TypeScript version difference between my machine and CI.
What it actually was: Next.js 16 generates global route types (`LayoutProps`, `PageProps`) into `.next/types` during `dev`/`build`. My local `.next` existed from running Playwright; CI had a clean checkout.
How I found it: `gh run view --log-failed`, then deleting `.next` locally reproduced it.
Fix: `typecheck` script runs `next typegen && tsc --noEmit`.
Test added so it can't come back: CI itself (clean checkout every run); verified locally by typechecking after `rm -rf .next`.

### 2026-12-06 — Fresh clone: `No module named pytest`
Phase: 0 (manual test 0.1: fresh clone, README only)
What I saw: `./tasks.sh test` in a fresh clone failed with `No module named pytest`.
First guess: tasks.sh pointing at the wrong venv.
What it actually was: the venv was created but never activated, so `pip install` went to the global Python and the venv held only pip. The README didn't have an explicit activate step.
How I found it: `pip list` inside the clone's venv showed only pip.
Fix: README setup has an explicit `source .venv/Scripts/activate` before `pip install`; `tasks.sh` checks the venv first and prints the setup command instead of a raw import error. Confirmed the pinned requirements also work on Python 3.14 (CI stays on 3.11).
Test added so it can't come back: manual test 0.1 (fresh clone, README only) stays in the checklist.

### 2026-12-06 — 17 corpus matches have overs with 5 or 7 legal balls
Phase: 1
What I saw: `build_corpus` reports 17 of 1,487 matches with a completed over that isn't 6 legal balls.
First guess: wides/no-balls being counted as legal.
What it actually was: genuine umpire miscounts recorded in the source data (the demo match has none; the 6-legal-balls test passes on it).
How I found it: `odd_overs` column in `corpus/matches.csv`.
Fix: keep the matches, flag them (`odd_overs`), don't fail the build. The simulator uses per-ball rates, so a miscounted over doesn't bias it.
Test added so it can't come back: `test_six_legal_balls_per_completed_over` (strict on the demo match).
