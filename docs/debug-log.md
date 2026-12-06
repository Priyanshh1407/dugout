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

### 2026-12-06 — "Who walks in?" skipped the batter who actually walked in
Phase: 6
What I saw: after Hardik's wicket in the 20th, the reveal said the captain sent in Ashwin, and Karthik wasn't even an option. In reality Karthik walked in. Same at 31/4: Hardik wasn't offered after Axar's run-out.
First guess: the reveal file mixed up two decisions.
What it actually was: `state_at` reads the crease from the *next* ball. Right after a wicket, the next ball already shows the new batter, so he counted as "in" and the options started one batter too late. Every "promote" fork was also one wicket late.
How I found it: printed balls 114–124 of the chase next to the decision's options.
Fix: `state_at(..., after_wicket=True)` leaves the new batter's slot vacant; `apply_actions` fills it from the (possibly promoted) batting order. Regenerated decisions/forks/narration (243 forks).
Test added so it can't come back: `test_who_walks_in_offers_the_real_next_batter`, `test_vacant_slot_is_filled_after_a_promotion`, `test_vacant_state_simulates_the_same_as_the_real_crease`.

### 2026-12-06 — The 20th-over reveal vanished before anyone could read it
Phase: 6
What I saw: Playwright: after calling the 20th, `captain-choice` showed "Dinesh Karthik", not Nawaz.
First guess: the reveal looked up the wrong decision.
What it actually was: the ball after the 20th-over call is Hardik's wicket, itself a decision. The "who walks in?" card opened instantly and replaced the Nawaz reveal.
How I found it: the test's received text, then stepping the replay one ball at a time.
Fix: when a reveal lands on the same ball as the next decision, the replay holds 3.5 s on the reveal, then opens the next card.
Test added so it can't come back: `the 20th: hide the bowler while the call is open, reveal Nawaz after the ball, score it`.

### 2026-12-06 — Spoilers while the call was open
Phase: 6
What I saw: with "Who bowls the 20th?" open, the scoreboard said "Nawaz to bowl", and the Fork panel showed a chip "Iftikhar Ahmed bowls the 20th". Chips only list alternatives, so that chip told you Nawaz was the real pick.
First guess: none; found by looking at screenshots.
What it actually was: three panels reading the same ball data with no notion of a pending decision.
Fix: a `secret` flag in the replay store while a card is open: the scoreboard masks the next bowler / new batter (`maskSnapshot`), fork chips and the death table are hidden.
Test added so it can't come back: `maskSnapshot` unit tests; the Playwright 20th-over test checks "Nawaz to bowl" and the death table are absent while deciding.

### 2026-12-06 — Precompute took 85 minutes
Phase: 4
What I saw: ~600 LLM texts at ~12 a minute; near the end every Gemini call returned 429.
What it actually was: free-tier limits: per-minute at first, then Gemini's daily quota ran out. The fallback worked (Groq wrote the rest) but each text first waited out two Gemini 429s.
Fix: the cache makes reruns free (a keyless rerun rebuilds identical files in about a minute); `GEMINI_API_KEY= ./tasks.sh precompute` skips Gemini when its quota is gone.
Test added so it can't come back: `test_rate_limit_waits_then_falls_back_to_groq`; keyless rebuild checked byte-for-byte.

### 2026-12-06 — Keys added, but the LLM still did nothing
Phase: 4
What I saw: precompute said "234 narrations (0 from the LLM)"; the LLM eval was skipped, then (once the keys loaded) scored 6/30 with most answers empty.
First guess: the API keys were wrong.
What it actually was: three separate things. (1) The `.env` was in a different folder from the clone being run, and Next/Vitest only read `web/.env*`, never the repo-root `.env` the Python side uses. (2) Both default models had been retired: Gemini answered 404 "gemini-2.5-flash is no longer available to new users", Groq answered 404 for `llama-3.3-70b-versatile`. A bad key gives 401, so the keys were fine. (3) Once fixed, Groq's `openai/gpt-oss-120b` sometimes returned 400: it reasons before answering, the reasoning counts against `max_tokens: 300`, so long reasoning cut the JSON off.
How I found it: one tiny curl per provider printing only the HTTP status and error message (never the key), then the providers' model lists; for the 400, the same prompt replayed with and without `reasoning_effort: "low"`.
Fix: Next and Vitest load the repo-root `.env`; defaults are now `gemini-3.5-flash-lite` and `openai/gpt-oss-120b` (both overridable with GEMINI_MODEL / GROQ_MODEL); Groq calls use `reasoning_effort: "low"` with token headroom; the Python client waits out 429/503 (Retry-After, max 30 s) before its retry. The eval now paces calls for free-tier limits and counts a failed call as wrong (it used to count as a correct "clarify"). Result: Gemini 30/30, Groq alone 30/30.
Test added so it can't come back: `test_rate_limit_waits_then_falls_back_to_groq`; the opt-in eval (`RUN_LLM_EVAL=1`) with strict scoring. Lesson: free model names expire; never hard-code one without an env override and a non-LLM fallback.

### 2026-12-06 — Rules parser turned "agar" into Axar Patel
Phase: 4
What I saw: golden set 29/30. "agar Nawaz ki jagah Rauf last over daalta toh?" came back as "Axar Patel plays for India, who are batting, so they can't bowl".
First guess: the "ki jagah" (instead of) rule picked the wrong player.
What it actually was: typo-tolerant matching. "agar" (Hindi for "if") is one letter from the alias "axar", so it was read as a player and became the first name in the sentence.
How I found it: printed the parser's player mentions for that sentence.
Fix: a small list of common English/Hinglish words that are never fuzzy-matched to names (`NOT_NAMES` in `fallbackParser.ts`). Golden set 30/30.
Test added so it can't come back: the golden set (`fallbackParser.test.ts`) runs in CI.

### 2026-12-06 — Ladder label "74 now" rendered huge-bold and smeared
Phase: 5
What I saw: in the screenshot, the "now" label on the Chase ladder looked heavier and blurred compared with the other labels.
First guess: the SVG text overlapping another label.
What it actually was: a CSS class clash. The marker group had class `score`, and `.score` is the giant scoreboard style (display font, weight 800, text glow), which leaked into the SVG text.
How I found it: compared the computed styles of two ladder labels in DevTools.
Fix: marker classes are prefixed (`mk-score`, `mk-target`, ...).
Test added so it can't come back: the 1440/390 visual snapshots.

### 2026-12-06 — All Playwright tests timed out waiting for the scoreboard
Phase: 5
What I saw: 13 of 17 browser tests failed with "waiting for getByTestId('over-counter')" right after a rebuild.
First guess: the data fetch was broken in the production build.
What it actually was: an old `next start` from a manual check was still holding port 3000. Playwright's `reuseExistingServer` reused it, so the old server was serving pages that referenced chunk files the new build had replaced.
How I found it: `curl localhost:3000` answered even though I had stopped the server task; `Get-NetTCPConnection -LocalPort 3000` showed the leftover process.
Fix: killed the process; reran: 17/17. The testing guide now says to free port 3000 before `./tasks.sh e2e`.
Test added so it can't come back: none (environment issue); documented in docs/testing.md.

### 2026-12-06 — "31/4 at 7.1" didn't match the data
Phase: 5
What I saw: a test expected 31/4 at `?at=2.7.1` but got 34/4; another expected 144/5 before the 20th but got 144/4.
First guess: an off-by-one in the replay position.
What it actually was: my test expectations were wrong. Axar was run out on the 1st ball of the 7th over, which is 6.1 overs in cricket notation (the plan's "7.1" meant over 7, ball 1). Hardik fell on the first ball of the 20th, so India were 144/4 before it.
How I found it: printed the ball where `wickets` first became 4.
Fix: corrected the tests; `?at=` uses cricket notation (overs.balls bowled) everywhere.
Test added so it can't come back: `match.test.ts` pins 2.6.1 = 31/4 and 2.19.0 = 144/4.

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
