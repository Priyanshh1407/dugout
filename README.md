# Dugout

*Make the captain's call before the captain does.*

**Live:** [dugout-azure.vercel.app](https://dugout-azure.vercel.app) · [Start at the last over](https://dugout-azure.vercel.app/?at=2.19.0&side=Pakistan) · [How it was tested](https://dugout-azure.vercel.app/how-it-works)

![Over 20, India need 16 off 6. Who bowls it?](docs/img/hero-call.png)

## The match

MCG, 23 October 2022. India were 31/4 in the seventh over chasing 160. Kohli and Pandya rebuilt, Kohli took Rauf for two sixes in the 19th, and it came down to 16 off the last over. Shaheen, Naseem, Rauf and Shadab had bowled out, so Babar had to choose between the left-arm spin of Mohammad Nawaz and the part-time off-spin of Iftikhar Ahmed. He went with Nawaz. What followed was a wicket, a no-ball hit for six, a free hit that bowled Kohli for three byes, a stumping, and Ashwin leaving a wide before scoring the winning run off the final ball.

| | Score | Overs |
|---|---|---|
| Pakistan | 159/8 | 20 |
| India | 160/6 | 20 |

*India won by 4 wickets.*

Fans still argue about that last over. Dugout lets you replay the match and take the decision yourself.

## Taking the call

Pick a side: India, Pakistan or both. The replay runs ball by ball and stops at each of the 21 real decisions the captains faced: who bowls from over 15 onwards, and who walks in after each wicket from over 6. You have 15 seconds (8 at the death) to choose. The captain's choice is only loaded once the ball has been bowled, then a simulator scores both calls on the team's chance of winning.

For the 20th over, the simulator's numbers for Pakistan:

| Bowler | Overs left | Pakistan win chance |
|---|---|---|
| Iftikhar Ahmed | 4 | 89.6% |
| Mohammad Nawaz (bowled it) | 1 | 85.9% |

You can also ask your own what-if at any ball, in English or Hinglish ("agar Nawaz ki jagah Shadab last over daalta toh?"), and see the simulated result next to what actually happened.

## What's in the app

| | |
|---|---|
| Ball-by-ball replay | Score, run rates, win probability and the worm. Any ball is linkable: `?at=2.19.0` is innings 2, over 19, ball 0. |
| Team sheets | Both XIs in batting order, captain and keeper marked. Tap a player for what the model learned about them, with the number of balls behind it. |
| Captain's Call | 21 timed decisions, revealed after the ball, scored against the captain. |
| What-ifs | 243 precomputed scenarios, reachable by typing the question in plain language. |
| Death overs | From over 16, each available bowler's win chance for the over and the equation in big type. |
| Chase ladder | Score, target and projected total with an 80% range, drawn to scale. |
| Key moments | Jump straight to 31/4, Kohli v Rauf, the last over, the free hit or the last ball. |
| Explanations | Tap any term (required rate, free hit, win probability) for what it means at that ball. |
| Share | A result link with its own preview card. |
| Offline | Installable, and the replay works without a connection after the first visit. |

| | |
|---|---|
| ![Death overs, 20th over](docs/img/death-overs.png) | ![Share card](docs/img/share-card.png) |

## Architecture

```
Cricsheet JSON ─► pipeline (Python)
                   ├─ ball snapshots + state machine
                   ├─ Monte Carlo simulator (numpy, 9 outcomes per ball, empirical-Bayes player effects)
                   ├─ backtest on 634 unseen 2024 chases ─► docs/backtest.md
                   └─ precompute: worm, 243 forks, decisions, death tables, LLM text (number-guarded, cached)
                        ─► web/public/data/*.json (0.5 MB)
web (Next.js) ─► static page reads the JSON; one route (/api/parse) turns typed what-ifs into actions
```

- **Every number comes from the simulator, never the LLM.** The LLM only parses questions and rewrites template sentences; a number guard rejects any sentence containing a number not in the simulator's facts.
- **Precomputed** so the demo can't break: no backend to wake up, no live LLM call on the page except the optional what-if parser, which falls back to a rules parser (30/30 on the golden set).
- **Reproducible:** fixed seeds; the LLM text is cached in `data/processed/ai_cache/`, so a keyless `./tasks.sh precompute` rebuilds byte-identical files.

## Testing

| Layer | What | Command |
|---|---|---|
| Python | state machine, simulator, backtest maths, number guard, decisions (85 fast + slow) | `./tasks.sh test`, `./tasks.sh test-slow` |
| Web unit | parser golden set, fork lookup, scoring, ladder geometry, replay maths | `./tasks.sh test` |
| Browser | replay, forks, explain, Captain's Call, your side & squads, death overs, share, offline, axe, 390 px, screenshots (51) | `./tasks.sh e2e` |
| Real LLM | golden set against Gemini/Groq (opt-in, uses quota) | `cd web && RUN_LLM_EVAL=1 npx vitest run src/lib/llmParse.eval.test.ts --silent=false` |
| Production | demo story on the live URL, every 6 h | `cd web && BASE_URL=https://… npx playwright test prod-smoke` |

Full manual + automated guide: [docs/testing.md](docs/testing.md). Bugs and how they were found: [docs/debug-log.md](docs/debug-log.md).

## Known limits

- No ball-tracking data, so no wagon wheels or pitch maps.
- Run-outs aren't modelled as a separate outcome; they're part of the wicket rate.
- No DLS / reduced-overs matches (excluded from fitting and backtest).
- The simulator slightly overrates chasers who are behind the rate (40-50% bucket in the calibration) and doesn't beat a run-rate projection for the final score after 10 overs (it does after 15). See `/backtest`.
- Captain's Call answers are protected by honest UX (fetched after the ball), not security: the files are public.
- The friends leaderboard is mock data, labelled as such.

## AI used

- **In the app:** Google Gemini (`gemini-3.5-flash-lite`) with Groq (`openai/gpt-oss-120b`) as the fallback: parsing typed what-ifs, narrating forks, writing the tap-to-explain lines. All output validated (zod + roster checks + number guard).
- **Building it:** Claude Code (Anthropic) as a coding assistant.

## Setup

Needs Python 3.11+ and Node 22. From the repo root, in Git Bash:

```bash
# pipeline: create the venv, ACTIVATE it, then install
cd pipeline
python -m venv .venv
source .venv/Scripts/activate        # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cd ..

# web
cd web
npm ci
npx playwright install chromium
cd ..
```

Activate the venv **before** `pip install`, otherwise the packages go into your global Python and the venv stays empty. `./tasks.sh` uses the venv's Python directly, so it works whether or not the venv is active.

Raw data (only needed to rebuild the processed files; the demo match JSON is committed):

```bash
mkdir -p data/raw && cd data/raw
curl -LO https://cricsheet.org/downloads/t20s_male_json.zip
curl -LO https://cricsheet.org/downloads/ipl_json.zip
unzip -q t20s_male_json.zip -d t20s && unzip -q ipl_json.zip -d ipl
```

## Commands

Run from the repo root in **Git Bash** (Windows), or any shell on macOS/Linux. CI uses the matching `make` targets.

| Command | What it does |
|---|---|
| `./tasks.sh test` | pytest (fast), Vitest, typecheck, lint |
| `./tasks.sh test-slow` | full-match scorecard checks |
| `./tasks.sh e2e` | Playwright |
| `./tasks.sh data` | build the demo match JSON + test fixture |
| `./tasks.sh corpus` | build the 2022–2024 fitting/backtest corpus |
| `./tasks.sh types` | regenerate TS types from the pydantic models |
| `./tasks.sh dev` | Next.js dev server on :3000 |

(PowerShell users: `.\tasks.ps1 <task>` does the same.)

## Layout

```
pipeline/   Python: Cricsheet → ball snapshots, simulator, backtest, precompute
web/        Next.js app (static data + one parse route)
data/       processed/ is committed (demo match); raw/ and corpus/ are rebuilt
docs/       debug log, backtest report
```

No test calls Cricsheet or an LLM; everything runs on committed fixtures.

## Optional: AI keys

Everything works without keys (rules parser + template text). To turn on the LLM layer,
copy `.env.example` to `.env` and set `GEMINI_API_KEY` (Groq is the fallback: `GROQ_API_KEY`).
On Vercel, add the same variables in Project Settings → Environment Variables.
Default models: `gemini-3.5-flash-lite` and `openai/gpt-oss-120b` (override with `GEMINI_MODEL` / `GROQ_MODEL`).
Real-LLM eval: `cd web && RUN_LLM_EVAL=1 npx vitest run src/lib/llmParse.eval.test.ts --silent=false`.

## Data

Ball-by-ball data from [Cricsheet](https://cricsheet.org). Odds are simulations, not predictions.
