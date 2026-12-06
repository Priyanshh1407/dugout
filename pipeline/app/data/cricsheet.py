"""Turn one Cricsheet match JSON into a MatchTimeline.

We keep the innings state ourselves (score, wickets, legal balls, free hits)
instead of trusting ball numbering: wides and no-balls are re-bowled, so an over
can have 7+ deliveries, and Cricsheet's `over` field is 0-based.
"""

from __future__ import annotations

from collections import Counter
from datetime import date

from .models import (
    NOT_A_WICKET,
    BallSnapshot,
    Innings,
    MatchInfo,
    MatchTimeline,
    OverBowler,
    Wicket,
    phase_of,
)

EXTRA_PRIORITY = ("wides", "noballs", "penalty", "byes", "legbyes")


def _result_text(info: dict) -> tuple[str | None, str]:
    out = info.get("outcome", {})
    winner = out.get("winner")
    if winner:
        by = out.get("by", {})
        if "runs" in by:
            txt = f"{winner} won by {by['runs']} runs"
        elif "wickets" in by:
            txt = f"{winner} won by {by['wickets']} wickets"
        else:
            txt = f"{winner} won"
        if "eliminator" in out:
            txt += " (Super Over)"
        if "method" in out:
            txt += f" ({out['method']})"
        return winner, txt
    return None, out.get("result", "unknown").capitalize()


def _innings(raw_inn: dict, number: int, teams: list[str], target_fallback: int | None,
             overs_limit: int) -> Innings:
    batting = raw_inn["team"]
    bowling = next(t for t in teams if t != batting)

    tgt = raw_inn.get("target")
    target = tgt["runs"] if tgt else target_fallback
    target_overs = (tgt.get("overs") if tgt else None) or (overs_limit if target else None)

    score = raw_inn.get("penalty_runs", {}).get("pre", 0)
    wickets = 0
    legal = 0
    free_hit = False
    delivery_idx = 0

    balls: list[BallSnapshot] = []
    plan: list[OverBowler] = []
    order: list[str] = []
    fell: list[Wicket] = []

    for ov in raw_inn["overs"]:
        over_no = ov["over"] + 1  # Cricsheet is 0-based
        in_over = 0
        bowler_legal: Counter[str] = Counter()
        bowler_any: Counter[str] = Counter()

        for d in ov["deliveries"]:
            for name in (d["batter"], d["non_striker"]):
                if name not in order:
                    order.append(name)

            extras = d.get("extras", {})
            is_legal = "wides" not in extras and "noballs" not in extras
            extra_type = next((e for e in EXTRA_PRIORITY if e in extras), None)

            runs = d["runs"]
            score += runs["total"]
            if is_legal:
                legal += 1
                in_over += 1
                bowler_legal[d["bowler"]] += 1
            bowler_any[d["bowler"]] += 1

            dismissals = []
            for w in d.get("wickets", []):
                counts = w["kind"] not in NOT_A_WICKET
                wk = Wicket(
                    player_out=w["player_out"],
                    kind=w["kind"],
                    fielders=[f.get("name", "") for f in w.get("fielders", []) if f.get("name")],
                    counts=counts,
                )
                dismissals.append(wk)
                fell.append(wk)
                if counts:
                    wickets += 1

            # A no-ball makes the next delivery a free hit. A free hit carries over
            # a wide or another no-ball, and is used up only by a legal delivery.
            this_free_hit = free_hit
            if "noballs" in extras:
                free_hit = True
            elif this_free_hit and "wides" in extras:
                free_hit = True
            else:
                free_hit = False

            runs_needed = balls_left = None
            required_rate = None
            if target is not None:
                runs_needed = max(target - score, 0)
                balls_left = max(target_overs * 6 - legal, 0)
                required_rate = round(runs_needed * 6 / balls_left, 3) if balls_left else None

            balls.append(BallSnapshot(
                innings=number,
                over=over_no,
                ball_in_over=in_over,
                legal_balls=legal,
                delivery=delivery_idx,
                batter=d["batter"],
                non_striker=d["non_striker"],
                bowler=d["bowler"],
                runs_batter=runs["batter"],
                runs_extras=runs["extras"],
                runs_total=runs["total"],
                extras=extras,
                extra_type=extra_type,
                is_legal=is_legal,
                dismissals=dismissals,
                score=score,
                wickets=wickets,
                run_rate=round(score * 6 / legal, 3) if legal else 0.0,
                target=target,
                runs_needed=runs_needed,
                balls_left=balls_left,
                required_rate=required_rate,
                phase=phase_of(over_no),
                free_hit=this_free_hit,
                next_free_hit=free_hit,
            ))
            delivery_idx += 1

        counts = bowler_legal or bowler_any
        plan.append(OverBowler(
            over=over_no,
            bowler=counts.most_common(1)[0][0],
            split=len(bowler_any) > 1,
        ))

    return Innings(
        number=number,
        batting_team=batting,
        bowling_team=bowling,
        target=target,
        target_overs=target_overs,
        balls=balls,
        bowling_plan=plan,
        batting_order=order,
        wickets=fell,
        final_score=score,
        final_wickets=wickets,
        legal_balls=legal,
    )


def build_timeline(raw: dict, match_id: str) -> MatchTimeline:
    info = raw["info"]
    teams = info["teams"]
    overs_limit = info.get("overs", 20)
    winner, result = _result_text(info)

    regular = [i for i in raw["innings"] if not i.get("super_over")]
    innings: list[Innings] = []
    for n, raw_inn in enumerate(regular, start=1):
        fallback = innings[0].final_score + 1 if n == 2 and innings else None
        innings.append(_innings(raw_inn, n, teams, fallback, overs_limit))

    ev = info.get("event", {})
    return MatchTimeline(
        match=MatchInfo(
            id=str(match_id),
            date=info["dates"][0],
            event=ev.get("name"),
            venue=info.get("venue"),
            city=info.get("city"),
            teams=teams,
            toss_winner=info.get("toss", {}).get("winner"),
            toss_decision=info.get("toss", {}).get("decision"),
            winner=winner,
            result=result,
            overs=overs_limit,
            players=info.get("players", {}),
        ),
        innings=innings,
    )


def corpus_skip_reason(raw: dict, start: date, end: date) -> str | None:
    """Why a match is left out of the fitting/backtest corpus, or None to keep it."""
    info = raw["info"]
    d = date.fromisoformat(info["dates"][0])
    if not (start <= d <= end):
        return "out of date range"
    if info.get("overs", 20) != 20:
        return "not 20 overs"
    out = info.get("outcome", {})
    if "winner" not in out:
        return "no result / tie"
    if "method" in out:
        return "DLS or other method"
    if "eliminator" in out:
        return "decided by Super Over"
    regular = [i for i in raw["innings"] if not i.get("super_over")]
    if len(regular) != 2:
        return "not two innings"
    tgt = regular[1].get("target", {})
    if tgt.get("overs", 20) != 20:
        return "reduced-overs chase"
    return None
