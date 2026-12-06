"""Replay mode: turn real deliveries into the engine's forced-outcome format, so the
engine's state machine can be checked against what actually happened."""

from __future__ import annotations

from app.data.models import BallSnapshot, MatchTimeline

from .outcomes import DOT, FOUR, NOBALL, ONE, SIX, THREE, TWO, WIDE, WKT


def _k(b: BallSnapshot) -> int:
    if "wides" in b.extras:
        return WIDE
    if "noballs" in b.extras:
        return NOBALL
    if any(d.counts for d in b.dismissals):
        return WKT
    return [DOT, ONE, TWO, THREE, FOUR, FOUR, SIX, SIX][min(b.runs_total, 7)]


def _ran(b: BallSnapshot) -> int:
    """Runs the batters actually ran (decides whether they swapped ends)."""
    ran = 0 if b.runs_batter in (4, 6) else b.runs_batter  # boundaries aren't run
    for e in ("byes", "legbyes"):
        v = b.extras.get(e, 0)
        ran += 0 if v == 4 else v
    if "wides" in b.extras:
        w = b.extras["wides"]
        ran += 0 if w == 5 else w - 1  # 5 wides = wide + boundary
    return ran


def forced_outcomes(tl: MatchTimeline, innings: int, from_delivery: int = 0) -> dict:
    balls = tl.innings_no(innings).balls
    f = {"k": [], "runs": [], "ran": [], "any_out": [], "wkt_counts": [], "out_striker": [], "new_on_strike": []}
    for i in range(from_delivery, len(balls)):
        b = balls[i]
        d = b.dismissals[0] if b.dismissals else None
        f["k"].append(_k(b))
        f["runs"].append(b.runs_total)
        f["ran"].append(_ran(b))
        f["any_out"].append(d is not None)
        f["wkt_counts"].append(bool(d and d.counts))
        f["out_striker"].append(bool(d and d.player_out == b.batter))
        nxt = balls[i + 1] if i + 1 < len(balls) else None
        if d is not None and nxt is not None:
            stayed = b.non_striker if d.player_out == b.batter else b.batter
            new = next((p for p in (nxt.batter, nxt.non_striker) if p != stayed), None)
            f["new_on_strike"].append(nxt.batter == new)
        else:
            f["new_on_strike"].append(None)
    return f
