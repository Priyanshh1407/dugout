<div align="center">

# 🏏 D U G O U T

### *Make the captain's call — before the captain does.*

**India v Pakistan · ICC Men's T20 World Cup 2022 · MCG · 23 Oct 2022**
Replayed ball by ball. Every number from a simulator that was backtested on 634 chases it never saw.

[![Play it live](https://img.shields.io/badge/▶_PLAY_THE_LAST_OVER-dugout--azure.vercel.app-ff6a1a?style=for-the-badge&labelColor=0a0f0c)](https://dugout-azure.vercel.app/?at=2.19.0)
&nbsp;
[![How it was tested](https://img.shields.io/badge/THIRD_UMPIRE-how_it_was_tested-f2f4ee?style=for-the-badge&labelColor=0a0f0c)](https://dugout-azure.vercel.app/how-it-works)

![Captain's Call: who bowls the 20th over? 16 needed off 6](docs/img/hero-call.png)

</div>

```
 ┌──────────────────────────────────────────────────────────────────────────┐
 │  PAKISTAN  159/8 (20)                     INDIA  160/6 (20)              │
 │                                                                          │
 │  INDIA 31/4 IN THE 7TH OVER.  KOHLI v RAUF.  16 NEEDED OFF THE LAST 6.   │
 │  A NO-BALL.  A FREE HIT.  2 OFF THE LAST BALL.                           │
 │                                                                          │
 │  "Why did Babar give Nawaz the 20th?"  ── Dugout lets you find out.      │
 └──────────────────────────────────────────────────────────────────────────┘
```

## 🎯 The fan problem

Every big match ends in the same argument: *"Why did he bowl Nawaz?"* *"Why send Karthik ahead of Ashwin?"*
Fans relive these calls for years — but nobody can test the alternative. Highlights show what happened, not what *could* have.

**Dugout puts you in the dugout.** Pick your side, and the replay stops at every real captain's decision. You make the call with a countdown running. Then the ball is bowled, the captain's real choice is revealed, and a simulator scores who gave the team the better chance.

## ⚡ Play it in 30 seconds

| | |
|---|---|
| 🔥 **The last over** — Babar's call: Nawaz or Iftikhar? | [`/?at=2.19.0&side=Pakistan`](https://dugout-azure.vercel.app/?at=2.19.0&side=Pakistan) |
| 🇮🇳 **Be Rohit** — make India's calls only | [`/?side=India`](https://dugout-azure.vercel.app/?side=India) |
| 📉 **31/4** — the collapse, then the comeback | [`/?at=2.6.1`](https://dugout-azure.vercel.app/?at=2.6.1) |
| 🏆 **Bragging rights** — the share card | [`/share/3-1`](https://dugout-azure.vercel.app/share/3-1) |

## 🧢 The playing XI (+ the 12th man)

| # | Feature | What the fan gets |
|---|---|---|
| 1 | **Replay** | The whole match ball by ball: score, win probability, and a worm of India's chances before every ball. `?at=2.19.0` jumps anywhere (innings.overs.balls). |
| 2 | **Your side & squads** | Pick India, Pakistan or both — you only make (and are scored on) your captain's calls. Both XIs in batting order, tap any player. |
| 3 | **Captain's Call** | The replay pauses at 21 real decisions (overs 15–20, every wicket after over 6). Pick before the captain; the answer is downloaded only *after* the ball. |
| 4 | **The Fork** | *"agar Nawaz ki jagah Shadab last over daalta toh?"* — type a what-if in English, Hinglish, nicknames or typos. New odds and score range, next to reality. |
| 5 | **Death Overs** | From over 16 the ground heats up: a bowler table with win chances for the over, "16 needed off 6" as the hero, wicket flashes. |
| 6 | **Chase ladder** | Score, target and projected total with its 80% range, drawn to true scale (2 px per run). |
| 7 | **Tap-to-explain** | Every underlined term opens a definition plus what it means *at this ball*. |
| 8 | **Key moments** | One tap to 31/4, Kohli v Rauf, the last over, the free hit, the last ball — found in the data, not hard-coded. |
| 9 | **Player cards** | What the simulator learned about each player, in plain words, always with the number of balls behind it. |
| 10 | **Share card** | *"I out-captained the captains 3–1"* — a link with its own preview image for WhatsApp and X. |
| 11 | **Offline** | Installable as an app; after one visit the replay works in airplane mode. |
| 12th | **How it works** | [`/how-it-works`](https://dugout-azure.vercel.app/how-it-works): three lines, then the full backtest. |

<table><tr>
<td width="62%"><img src="docs/img/death-overs.png" alt="Death Overs: Pakistan's chance with each bowler for the 20th"></td>
<td width="38%"><img src="docs/img/share-card.png" alt="Share card: I out-captained the captains 3–1"><br><br><sub>The ground turns red from over 16. Iftikhar 89.6% vs Nawaz 85.9% — the simulator's view of Babar's call.</sub></td>
</tr></table>

## 🏟️ Pitch report: architecture (why it's precomputed and static)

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

## 📺 Third umpire: testing

| Layer | What | Command |
|---|---|---|
| Python | state machine, simulator, backtest maths, number guard, decisions (85 fast + slow) | `./tasks.sh test`, `./tasks.sh test-slow` |
| Web unit | parser golden set, fork lookup, scoring, ladder geometry, replay maths | `./tasks.sh test` |
| Browser | replay, forks, explain, Captain's Call, your side & squads, death overs, share, offline, axe, 390 px, screenshots (51) | `./tasks.sh e2e` |
| Real LLM | golden set against Gemini/Groq (opt-in, uses quota) | `cd web && RUN_LLM_EVAL=1 npx vitest run src/lib/llmParse.eval.test.ts --silent=false` |
| Production | demo story on the live URL, every 6 h | `cd web && BASE_URL=https://… npx playwright test prod-smoke` |

Full manual + automated guide: [docs/testing.md](docs/testing.md). Bugs and how they were found: [docs/debug-log.md](docs/debug-log.md).

## 📝 Known limits (the honest scorecard)

- No ball-tracking data, so no wagon wheels or pitch maps.
- Run-outs aren't modelled as a separate outcome; they're part of the wicket rate.
- No DLS / reduced-overs matches (excluded from fitting and backtest).
- The simulator slightly overrates chasers who are behind the rate (40-50% bucket in the calibration) and doesn't beat a run-rate projection for the final score after 10 overs (it does after 15). See `/backtest`.
- Captain's Call answers are protected by honest UX (fetched after the ball), not security: the files are public.
- The friends leaderboard is mock data, labelled as such.

## 🤖 AI used

- **In the app:** Google Gemini (`gemini-3.5-flash-lite`) with Groq (`openai/gpt-oss-120b`) as the fallback: parsing typed what-ifs, narrating forks, writing the tap-to-explain lines. All output validated (zod + roster checks + number guard).
- **Building it:** Claude Code (Anthropic) as a coding assistant.

## 🧰 Dressing room: setup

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

## 📋 Commands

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

## 🗂️ Layout

```
pipeline/   Python: Cricsheet → ball snapshots, simulator, backtest, precompute
web/        Next.js app (static data + one parse route)
data/       processed/ is committed (demo match); raw/ and corpus/ are rebuilt
docs/       debug log, backtest report
```

No test calls Cricsheet or an LLM; everything runs on committed fixtures.

## 🔑 Optional: AI keys

Everything works without keys (rules parser + template text). To turn on the LLM layer,
copy `.env.example` to `.env` and set `GEMINI_API_KEY` (Groq is the fallback: `GROQ_API_KEY`).
On Vercel, add the same variables in Project Settings → Environment Variables.
Default models: `gemini-3.5-flash-lite` and `openai/gpt-oss-120b` (override with `GEMINI_MODEL` / `GROQ_MODEL`).
Real-LLM eval: `cd web && RUN_LLM_EVAL=1 npx vitest run src/lib/llmParse.eval.test.ts --silent=false`.

---

<div align="center"><sub>Ball-by-ball data: <a href="https://cricsheet.org">Cricsheet</a> · Odds are simulations, not predictions · Built for the Dream11 case study</sub></div>
