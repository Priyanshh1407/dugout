"""Build the fitting/backtest corpus: every eligible 2022-2024 men's T20I and IPL
match as one flat delivery table, plus a match index.

    python -m scripts.build_corpus
Writes data/processed/corpus/{deliveries.csv.gz, matches.csv, skipped.json}.
"""

from __future__ import annotations

import json
from collections import Counter
from datetime import date

import pandas as pd

from app.data.cricsheet import build_timeline, corpus_skip_reason
from scripts.build_match import DEMO_MATCH_ID, PROCESSED, RAW

START, END = date(2022, 1, 1), date(2024, 12, 31)
SOURCES = {"t20s": "t20i", "ipl": "ipl"}


def main() -> None:
    rows, matches = [], []
    skipped: Counter[str] = Counter()

    for sub, comp in SOURCES.items():
        for path in sorted((RAW / sub).glob("*.json")):
            raw = json.loads(path.read_text(encoding="utf-8"))
            reason = corpus_skip_reason(raw, START, END)
            if reason:
                skipped[reason] += 1
                continue
            mid = path.stem
            try:
                tl = build_timeline(raw, mid)
            except Exception as e:  # malformed file: log it, never crash the whole build
                skipped[f"build error: {type(e).__name__}"] += 1
                continue

            anomalies = sum(
                1 for inn in tl.innings
                for ov, n in Counter(b.over for b in inn.balls if b.is_legal).items()
                if n != 6 and ov != inn.balls[-1].over
            )
            m = tl.match
            matches.append({
                "match_id": mid, "date": m.date, "competition": comp, "event": m.event,
                "venue": m.venue, "team1": m.teams[0], "team2": m.teams[1], "winner": m.winner,
                "first_innings": tl.innings[0].final_score, "chase_team": tl.innings[1].batting_team,
                "is_demo": mid == DEMO_MATCH_ID, "odd_overs": anomalies,
            })
            for inn in tl.innings:
                for b in inn.balls:
                    out = next((d for d in b.dismissals if d.counts), None)
                    rows.append({
                        "match_id": mid, "date": m.date, "competition": comp,
                        "innings": inn.number, "batting_team": inn.batting_team,
                        "bowling_team": inn.bowling_team, "over": b.over,
                        "ball_in_over": b.ball_in_over, "legal_balls": b.legal_balls,
                        "delivery": b.delivery, "batter": b.batter, "non_striker": b.non_striker,
                        "bowler": b.bowler, "runs_batter": b.runs_batter,
                        "runs_extras": b.runs_extras, "runs_total": b.runs_total,
                        "extra_type": b.extra_type, "is_legal": b.is_legal,
                        "wicket": out is not None, "wicket_kind": out.kind if out else None,
                        "player_out": out.player_out if out else None,
                        "score": b.score, "wickets": b.wickets, "target": b.target,
                        "runs_needed": b.runs_needed, "balls_left": b.balls_left,
                        "phase": b.phase, "free_hit": b.free_hit,
                        "chase_won": (m.winner == inn.batting_team) if inn.number == 2 else None,
                    })

    out = PROCESSED / "corpus"
    out.mkdir(parents=True, exist_ok=True)
    pd.DataFrame(rows).to_csv(out / "deliveries.csv.gz", index=False)
    idx = pd.DataFrame(matches)
    idx.to_csv(out / "matches.csv", index=False)
    (out / "skipped.json").write_text(json.dumps(dict(skipped), indent=1), encoding="utf-8", newline="\n")

    print(f"kept {len(idx)} matches ({(idx.competition == 'ipl').sum()} IPL, "
          f"{(idx.competition == 't20i').sum()} T20I), {len(rows)} deliveries")
    print(f"matches with odd-length overs: {(idx.odd_overs > 0).sum()}")
    print("skipped:", dict(skipped.most_common()))


if __name__ == "__main__":
    main()
