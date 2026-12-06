"""Build the demo match timeline (and the trimmed test fixture) from Cricsheet.

    python -m scripts.build_match --match 1298150 --out ind_pak_2022.json --fixture
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from app.data.cricsheet import build_timeline
from app.data.models import MatchTimeline

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw"
PROCESSED = ROOT / "data" / "processed"
FIXTURES = ROOT / "pipeline" / "tests" / "fixtures"

DEMO_MATCH_ID = "1298150"  # India v Pakistan, T20 World Cup 2022, MCG


def find_raw(match_id: str) -> Path:
    for sub in ("t20s", "ipl"):
        p = RAW / sub / f"{match_id}.json"
        if p.exists():
            return p
    raise FileNotFoundError(f"{match_id}.json not found under {RAW} (run the Cricsheet download first)")


def trim(tl: MatchTimeline, innings: int = 2, from_over: int = 14) -> MatchTimeline:
    """Keep one innings from `from_over` onwards: small enough for unit tests."""
    inn = tl.innings_no(innings).model_copy(deep=True)
    inn.balls = [b for b in inn.balls if b.over >= from_over]
    inn.bowling_plan = [o for o in inn.bowling_plan if o.over >= from_over]
    return MatchTimeline(match=tl.match, innings=[inn])


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--match", default=DEMO_MATCH_ID)
    ap.add_argument("--out", default="ind_pak_2022.json")
    ap.add_argument("--fixture", action="store_true", help="also write tests/fixtures/mini_match.json")
    args = ap.parse_args()

    raw = json.loads(find_raw(args.match).read_text(encoding="utf-8"))
    tl = build_timeline(raw, args.match)

    PROCESSED.mkdir(parents=True, exist_ok=True)
    out = PROCESSED / args.out
    out.write_text(tl.model_dump_json(exclude_defaults=False), encoding="utf-8", newline="\n")
    print(f"wrote {out} ({out.stat().st_size // 1024} KB)")
    for inn in tl.innings:
        print(f"  innings {inn.number}: {inn.batting_team} {inn.final_score}/{inn.final_wickets}"
              f" in {inn.legal_balls // 6}.{inn.legal_balls % 6} overs, {len(inn.balls)} deliveries")
    print(f"  result: {tl.match.result}")

    if args.fixture:
        FIXTURES.mkdir(parents=True, exist_ok=True)
        fx = FIXTURES / "mini_match.json"
        fx.write_text(trim(tl).model_dump_json(indent=1), encoding="utf-8", newline="\n")
        print(f"wrote {fx}")


if __name__ == "__main__":
    main()
