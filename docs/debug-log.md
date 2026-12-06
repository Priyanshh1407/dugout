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
What it actually was: the README said `python -m venv .venv`, which on this machine uses Python 3.14 (the default on PATH), not the pinned 3.11, and the install step hadn't completed, so the venv held only pip. CI never saw it because setup-python pins 3.11.
How I found it: `pyvenv.cfg` in the clone's venv showed `version = 3.14.3` and `pip list` showed only pip.
Fix: README setup uses `uv venv --python 3.11` + `uv pip install -r requirements.txt`; `tasks.sh` checks the venv first and prints the setup command instead of a raw import error.
Test added so it can't come back: manual test 0.1 (fresh clone, README only) stays in the checklist.

### 2026-12-06 — 17 corpus matches have overs with 5 or 7 legal balls
Phase: 1
What I saw: `build_corpus` reports 17 of 1,487 matches with a completed over that isn't 6 legal balls.
First guess: wides/no-balls being counted as legal.
What it actually was: genuine umpire miscounts recorded in the source data (the demo match has none; the 6-legal-balls test passes on it).
How I found it: `odd_overs` column in `corpus/matches.csv`.
Fix: keep the matches, flag them (`odd_overs`), don't fail the build. The simulator uses per-ball rates, so a miscounted over doesn't bias it.
Test added so it can't come back: `test_six_legal_balls_per_completed_over` (strict on the demo match).
