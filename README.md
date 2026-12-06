# Dugout

Dugout replays a real T20 match ball by ball and asks the fan to make the captain's decisions before the captain does. Each call is scored against the captain's real choice by a simulator that was backtested on 634 matches it never saw.

The demo match is India v Pakistan, ICC Men's T20 World Cup 2022, at the MCG. Pakistan made 159/8; India chased 160 from 31/4, needing 16 off the last over.

**Live:** https://dugout-azure.vercel.app  
**Start at the last over:** https://dugout-azure.vercel.app/?at=2.19.0&side=Pakistan  
**How it was tested:** https://dugout-azure.vercel.app/how-it-works

![The 20th over: the replay pauses and asks who should bowl it](docs/img/hero-call.png)

## The problem

Fans argue about captaincy after every close match: why that bowler, why that batting order. Highlights show what happened, but there is no way to test what would have happened with a different call.

## How Dugout works

1. Pick your side: India, Pakistan or both. You make your captain's calls, and only those are scored.
2. The replay plays ball by ball and pauses at each of the 21 real decisions in the match (bowling changes from over 15, and the next batter after each wicket from over 6).
3. You choose against a countdown. The captain's choice is downloaded and revealed only after the ball is bowled.
4. The simulator compares the two choices by the team's chance of winning, and your score against the captain is kept.

At any point you can ask a what-if, such as "what if Shadab had bowled the 20th?", in English or Hinglish, and see the simulated odds and score range next to what actually happened.

## Features

| Feature | Description |
|---|---|
| Replay | Score, win probability and a chart of India's chances before every ball. Any position is linkable, e.g. `?at=2.19.0` (innings.overs.balls). |
| Your side and squads | Choose the team you support. Both XIs are listed in batting order, with a card for each player. |
| Captain's Call | Timed decisions at the real decision points, revealed after the ball and scored. |
| What-ifs | Free-text questions in English, Hinglish, nicknames or with typos, answered from 243 precomputed scenarios. |
| Death overs | From over 16: each available bowler's win chance for the over, the runs needed, and wicket alerts. |
| Chase ladder | Score, target and projected total with an 80% range, drawn to scale. |
| Explanations | Cricket terms can be tapped for a definition and what they mean at the current ball. |
| Key moments | Jumps to the turning points of the match, located from the data. |
| Player cards | What the simulator learned about each player, with the number of balls it is based on. |
| Sharing | A shareable result link with its own preview image. |
| Offline | Installable; after one visit the replay works without a connection. |

| | |
|---|---|
| ![Death overs table](docs/img/death-overs.png) | ![Share card](docs/img/share-card.png) |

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
