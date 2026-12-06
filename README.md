# Dugout

Replay a real T20 match ball by ball, make the captain's call before the captain does, and see what a backtested simulator says would have happened.

**Demo match:** India vs Pakistan, ICC Men's T20 World Cup 2022, MCG. Data from [Cricsheet](https://cricsheet.org). Odds are simulations, not predictions.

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
