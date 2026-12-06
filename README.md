# Dugout

Replay a real T20 match ball by ball, make the captain's call before the captain does, and see what a backtested simulator says would have happened.

**Demo match:** India vs Pakistan, ICC Men's T20 World Cup 2022, MCG. Data from [Cricsheet](https://cricsheet.org). Odds are simulations, not predictions.

## Setup

Needs Python 3.11 and Node 22.

```bash
# pipeline
cd pipeline
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt   # Git Bash on Windows (macOS/Linux: .venv/bin/pip)

# web
cd ../web
npm ci
npx playwright install chromium
```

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
