"""Narrator and Tap-to-explain text.

Both work the same way:
1. Build `facts`: every number the sentence may use, all computed by the simulator or
   read from the ball snapshot.
2. Write the template version from those facts (always correct, always available).
3. If an LLM key is set, ask the model to rewrite it in a fan's voice using only those
   facts. Run the number guard; if it fails, try once more; if that fails, keep the template.

Every item records its `facts` and `source` ("llm" or "template") so a test can re-check
every committed sentence against its facts.
"""

from __future__ import annotations

import json

from app.ai import client
from app.ai.guard import numbers_ok
from app.replay.grid import display, ordinal

NARRATOR_SYSTEM = (
    "You are the commentary voice of Dugout, a cricket replay app. You turn simulator results "
    "into 2 short sentences a cricket fan would say to a friend. Use ONLY the numbers in the "
    "FACTS JSON, written exactly as given (you may write 41% for 41). Do not add any other "
    "number, statistic, or score, in digits or words. Do not invent events. "
    "Reply with the 2 sentences only."
)
EXPLAIN_SYSTEM = (
    "You explain cricket terms for Dugout, a cricket replay app. Given a term, its plain "
    "definition and FACTS about the match right now, write ONE sentence on what the term means "
    "in this match at this moment. Use ONLY numbers in FACTS, exactly as given; no other numbers "
    "in digits or words. Reply with the sentence only."
)


def _rewrite(system: str, template: str, facts: dict) -> tuple[str, str]:
    # No availability check here: complete() answers from the committed cache even without a key,
    # so a fresh clone with no keys rebuilds exactly the committed text.
    prompt = f"FACTS: {json.dumps(facts, sort_keys=True)}\nPLAIN VERSION: {template}"
    for attempt in range(2):
        text = client.complete(system, prompt + ("" if attempt == 0 else "\n(Use only numbers from FACTS.)"))
        if text and numbers_ok(text, facts):
            return text, "llm"
    return template, "template"


def pct(x: float) -> int:
    return int(round(100 * x))


# ----------------------------------------------------------------------------- narrator

def narrate_fork(fork, fork_sum: dict, base_sum: dict, batting_team: str) -> dict:
    team = fork.team
    win_f, win_b = pct(fork_sum["win"][team]), pct(base_sum["win"][team])
    delta = win_f - win_b
    p10, p50, p90 = (int(round(fork_sum["final"][k])) for k in ("p10", "p50", "p90"))
    facts = {"win_fork": win_f, "win_base": win_b, "delta": abs(delta),
             "p10": p10, "p50": p50, "p90": p90}
    if fork.kind == "bowl":
        a = fork.actions[0]
        facts["over"] = a["over"]
        who = display(a["bowler"])
        what = f"{who} bowling the {ordinal(a['over'])}"
    else:
        who = display(fork.actions[0]["batter"])
        what = f"{who} walking in next"
    move = ("changes nothing" if delta == 0 else
            f"{'lifts' if delta > 0 else 'drops'} {team} from {win_b}% to {win_f}%")
    change = "no change" if delta == 0 else f"{'+' if delta > 0 else '-'}{abs(delta)}"
    headline = f"{fork.label}: {team} {win_f}% ({change})"
    template = (f"{what[0].upper() + what[1:]} {move} in the simulator. "
                f"{batting_team}'s median total becomes {p50}, with 80% of runs between {p10} and {p90}.")
    facts["band_pct"] = 80  # "80%" appears in the template
    text, source = _rewrite(NARRATOR_SYSTEM, template, facts)
    return {"id": fork.id, "headline": headline, "text": text, "facts": facts, "source": source,
            "headline_facts": {"win_fork": win_f, "delta": abs(delta), "over": facts.get("over", 0)}}


# ----------------------------------------------------------------------------- explain

GLOSSARY = {
    "required rate": "The runs per over the chasing side needs from now to the end to win.",
    "run rate": "Runs scored per over so far in the innings.",
    "economy": "Runs a bowler concedes per over. Lower is better for the bowler.",
    "powerplay": "Overs 1 to 6, when only two fielders may stand outside the 30-yard circle, so boundaries are easier.",
    "free hit": "The ball after a no-ball. The batter can't be out bowled, caught or lbw, so they can swing freely.",
    "death overs": "Overs 16 to 20, the end of the innings, when batters attack and bowlers defend.",
    "win probability": "The share of simulated finishes, from this exact moment, that each side wins.",
    "80% range": "The simulator's 10th to 90th percentile: 80% of simulated totals land inside it.",
    "Impact Player": "A substitute who can replace a player mid-match. It's an IPL rule, not used in this match.",
}


def moment_facts(tl, innings: int, over: int, delivery: int, wp: dict, figs: dict, bowler: str | None) -> dict:
    inn = tl.innings_no(innings)
    prev = inn.balls[delivery - 1] if delivery > 0 else None
    score, wkts, legal = (prev.score, prev.wickets, prev.legal_balls) if prev else (0, 0, 0)
    f = {"over": over, "score": score, "wickets": wkts, "overs_done": over - 1,
         "rr": round(score * 6 / legal, 2) if legal else 0}
    if innings == 2:
        need, balls = inn.target - score, 120 - legal
        f.update(target=inn.target, need=need, balls=balls, rrr=round(need * 6 / balls, 2) if balls else 0)
    f["win"] = pct(wp.get(inn.batting_team, 0))
    if bowler:
        g = figs.get(bowler)
        f.update(bowler_runs=g["runs"] if g else 0, bowler_overs=g["overs"] if g else "0.0",
                 economy=g["economy"] if g and g["economy"] is not None else 0)
    pp = [b for b in inn.balls if b.over <= 6]
    if over > 6 and pp:
        f.update(pp_score=pp[-1].score, pp_wickets=pp[-1].wickets)
    f["free_hits"] = sum(1 for b in inn.balls[:delivery] if b.free_hit and b.is_legal)
    f["death_start"], f["last_over"], f["pp_overs"] = 16, 20, 6
    return f


def explain_template(term: str, f: dict, team: str, bowler: str | None) -> str:
    o = f["over"]
    if term == "required rate":
        if "need" not in f:
            return f"There's no required rate yet: {team} are setting the target."
        return f"{team} need {f['need']} off {f['balls']} balls, so {f['rrr']} an over."
    if term == "run rate":
        if f["overs_done"] == 0:
            return f"{team} haven't faced a ball yet."
        return f"{team} are {f['score']}/{f['wickets']} after {f['overs_done']} overs: {f['rr']} an over."
    if term == "economy":
        if not bowler:
            return "Nobody is bowling right now."
        if f["economy"] == 0 and f["bowler_overs"] == "0.0":
            return f"{display(bowler)} is bowling this over and hasn't bowled before in this innings."
        return f"{display(bowler)}, bowling this over, has gone for {f['bowler_runs']} off {f['bowler_overs']} overs: {f['economy']} an over."
    if term == "powerplay":
        if o <= 6:
            return f"We're in the powerplay: over {o} of {f['pp_overs']}."
        return f"The powerplay is over; {team} made {f['pp_score']}/{f['pp_wickets']} in it."
    if term == "free hit":
        if f["free_hits"] == 0:
            return "There hasn't been a free hit yet in this innings."
        return f"There have been {f['free_hits']} free hits so far in this innings." if f["free_hits"] > 1 else \
            "There has been a free hit already in this innings."
    if term == "death overs":
        if o >= 16:
            return f"We're in the death overs: over {o} of {f['last_over']}."
        return f"The death overs start at over {f['death_start']}; this is over {o}."
    if term == "win probability":
        return f"Right now the simulator gives {team} {f['win']}% to win."
    if term == "80% range":
        return "On the chase ladder, the bracket around the projected total is this range."
    if term == "Impact Player":
        return "Not in this match: it was a World Cup game, and the rule only exists in the IPL."
    raise KeyError(term)


def explain_moment(term: str, facts: dict, team: str, bowler: str | None) -> dict:
    template = explain_template(term, facts, team, bowler)
    text, source = _rewrite(EXPLAIN_SYSTEM, f"TERM: {term}. DEFINITION: {GLOSSARY[term]} {template}", facts)
    if source == "template":
        text = template
    return {"text": text, "facts": facts, "source": source}
