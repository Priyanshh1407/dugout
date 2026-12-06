"""Precompute everything the web app shows, as static JSON in web/public/data/.

    python -m scripts.precompute            (about 5 minutes)

Files
- match.json      ball-by-ball timeline + win probability before every ball (the worm)
- forks.json      every supported what-if: win odds, score band, worm band, baseline id
- decisions.json  Captain's Call questions and options (no answers: those are in reveals)
- reveals.json    what the captain actually did + each option's fork id, keyed by decision
- death.json      overs 16-20: win probability with each eligible bowler
- narration.json  verdict text for every fork (number-guarded)
- explain.json    glossary + "in this match right now" text at the start of every over
- xi.json         both XIs with display names and aliases (for the what-if parser)
- players.json    each player's fitted multipliers + the balls behind them (player cards)
"""

from __future__ import annotations

import json
import time
from pathlib import Path

from app.ai.texts import GLOSSARY, explain_moment, moment_facts, narrate_fork, pct
from app.data.models import MatchTimeline
from app.replay.grid import DEATH_OVERS, aliases, bowler_figures, build_grid, display, summarise
from app.sim.engine import load_params, simulate
from app.sim.state import state_at
from scripts.build_match import PROCESSED, ROOT

OUT = ROOT / "web" / "public" / "data"
WORM_N = 3000  # same n and seed as the fork grid, so the worm matches every baseline exactly
SEED = 11


def dump(name: str, obj) -> int:
    path = OUT / name
    text = json.dumps(obj, separators=(",", ":"), ensure_ascii=False)
    path.write_text(text, encoding="utf-8", newline="\n")
    return len(text.encode())


def worm(tl: MatchTimeline) -> dict[str, list]:
    """Before every delivery of both innings: [win per team..., tie, p10, p50, p90 of this innings' total]."""
    out = {}
    teams = tl.match.teams
    for inn in (1, 2):
        balls = tl.innings_no(inn).balls
        rows = []
        for d in range(len(balls)):
            r = simulate(state_at(tl, inn, delivery=d), n=WORM_N, seed=SEED)
            pr = r.projection(inn)  # projected final total of this innings (for the chase ladder)
            rows.append([round(r.win_prob[t], 4) for t in teams] + [round(r.tie_prob, 4),
                        pr.final_p10, pr.final_p50, pr.final_p90])
        out[str(inn)] = rows
    return out


# outcome indexes in params (see app/sim/outcomes.py): 0 dot, 4 four, 5 six, 6 wicket, 7 wide
CARD_OUTCOMES = {"dot": 0, "four": 4, "six": 5, "wicket": 6, "wide": 7}


def player_cards(tl: MatchTimeline) -> dict:
    """For the 22 players: the simulator's fitted multipliers vs an average player in the same
    phase, and how many balls each is based on (0 balls = pure average, shown as such)."""
    p = load_params()
    nb, nw = p.meta.get("balls_bat", {}), p.meta.get("balls_bowl", {})
    cards = {}
    for team, players in tl.match.players.items():
        for name in players:
            bat, bowl = p.bat.get(name), p.bowl.get(name)
            cards[name] = {
                "team": team, "display": display(name),
                "bat": {"balls": nb.get(name, 0), **{k: round(bat[i], 2) for k, i in CARD_OUTCOMES.items() if k in ("four", "six", "wicket")}} if bat else None,
                "bowl": {"balls": nw.get(name, 0), **{k: round(bowl[i], 2) for k, i in CARD_OUTCOMES.items() if k in ("dot", "four", "six", "wicket")}} if bowl else None,
                "from": p.meta["from"][:4], "to": p.meta["to"][:4],
            }
    return cards


def main() -> None:
    t0 = time.perf_counter()
    OUT.mkdir(parents=True, exist_ok=True)
    tl = MatchTimeline.model_validate_json((PROCESSED / "ind_pak_2022.json").read_text(encoding="utf-8"))
    teams = tl.match.teams

    print("win probability before every ball ...")
    wp = worm(tl)
    final = [1.0 if tl.match.winner == t else 0.0 for t in teams] + [0.0]
    match = {"timeline": tl.model_dump(mode="json"), "teams": teams, "worm": wp, "final": final,
             "display": {p: display(p) for side in tl.match.players.values() for p in side}}

    print("fork grid ...")
    baselines, forks, decisions, reveals = build_grid(tl, seed=SEED)
    fork_rows, narration, by_start = {}, {}, {}
    for f in forks:
        s = summarise(f.result, f.innings)
        b = baselines[f.baseline]
        bat = tl.innings_no(f.innings).batting_team
        fork_rows[f.id] = {"id": f.id, "innings": f.innings, "start": f.start, "kind": f.kind,
                           "actions": f.actions, "label": f.label, "team": f.team,
                           "baseline": f.baseline, **s,
                           "delta": round(s["win"][f.team] - b["win"][f.team], 4)}
        narration[f.id] = narrate_fork(f, s, b, bat)
        key = f"{f.innings}.{f.start['delivery']}"
        by_start.setdefault(key, []).append(f.id)
    for key, ids in by_start.items():  # strongest what-ifs first, one per player (suggested chips)
        ids.sort(key=lambda i: -abs(fork_rows[i]["delta"]))
        seen, first, rest = set(), [], []
        for i in ids:
            who = json.dumps(fork_rows[i]["actions"][0].get("bowler") or fork_rows[i]["actions"][0].get("batter"))
            (rest if who in seen else first).append(i)
            seen.add(who)
        by_start[key] = first + rest

    death = {}
    for d in decisions:
        if d["kind"] == "bowler" and d["over"] in DEATH_OVERS:
            rev = reveals[d["id"]]
            rows = []
            for o in d["options"]:
                fid = rev["options"][o["name"]]
                row = fork_rows.get(fid) or baselines[fid]
                rows.append({"bowler": o["name"], "display": o["display"], "overs_left": o["overs_left"],
                             "win": row["win"][d["team"]], "fork": fid})
            death[f"{d['innings']}.{d['over']}"] = {"team": d["team"], "rows": sorted(rows, key=lambda r: -r["win"])}

    print("explain text ...")
    moments = {}
    for inn in (1, 2):
        innings = tl.innings_no(inn)
        for o in sorted({b.over for b in innings.balls}):
            d = next(i for i, b in enumerate(innings.balls) if b.over == o)
            bowler = innings.balls[d].bowler
            figs = bowler_figures(tl, inn, d)
            w = dict(zip(teams, wp[str(inn)][d][:2]))
            facts = moment_facts(tl, inn, o, d, w, figs, bowler)
            moments[f"{inn}.{o}"] = {t: explain_moment(t, facts, innings.batting_team, bowler) for t in GLOSSARY}

    xi = {team: [{"name": p, "display": display(p), "aliases": aliases(p)} for p in players]
          for team, players in tl.match.players.items()}

    sizes = {
        "players.json": dump("players.json", player_cards(tl)),
        "match.json": dump("match.json", match),
        "forks.json": dump("forks.json", {"baselines": baselines, "forks": fork_rows, "by_start": by_start}),
        "decisions.json": dump("decisions.json", decisions),
        "reveals.json": dump("reveals.json", reveals),
        "death.json": dump("death.json", death),
        "narration.json": dump("narration.json", narration),
        "explain.json": dump("explain.json", {"glossary": GLOSSARY, "moments": moments}),
        "xi.json": dump("xi.json", xi),
    }
    total = sum(sizes.values())
    llm = sum(1 for n in narration.values() if n["source"] == "llm")
    print(f"{len(fork_rows)} forks, {len(decisions)} decisions, {len(narration)} narrations ({llm} from the LLM)")
    for k, v in sizes.items():
        print(f"  {k:15} {v / 1024:7.0f} KB")
    print(f"total {total / 1024 / 1024:.2f} MB in {time.perf_counter() - t0:.0f}s -> {OUT}")


if __name__ == "__main__":
    main()
