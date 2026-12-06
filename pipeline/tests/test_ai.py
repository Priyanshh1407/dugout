"""Phase 4: number guard, precomputed files, decision points. No network: the LLM is
mocked, and the committed files are checked as they are."""

import json
from pathlib import Path

import pytest

from app.ai import client, texts
from app.ai.guard import bad_numbers, numbers_in, numbers_ok
from app.replay.grid import aliases, bowler_figures, bowler_options, ordinal
from app.sim.state import state_at

DATA = Path(__file__).resolve().parents[2] / "web" / "public" / "data"


def load(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


# ----------------------------------------------------------------------------- the guard

def test_guard_accepts_numbers_from_facts():
    facts = {"over": 20, "needed": 16, "win": 38}
    assert numbers_ok("16 needed off the 20th over; India win 38% of runs", facts)


def test_guard_rejects_invented_number():
    assert not numbers_ok("India win 38% and Kohli hits 3 sixes", {"win": 38})


def test_guard_catches_number_words():
    assert bad_numbers("India win 38%. Three more sixes and it's done.", {"win": 38}) == [3.0]


def test_guard_allows_rounding_but_not_drift():
    assert numbers_ok("Nawaz has gone at 9.67 an over", {"economy": 9.6667})
    assert not numbers_ok("Nawaz has gone at 9.7 an over", {"economy": 9.62})


def test_guard_ignores_cricket_words_and_format_names():
    assert numbers_in("Kohli hit a six in a T20 World Cup; sixes and fours everywhere") == []


def test_guard_catches_decimals_and_scores():
    assert set(bad_numbers("India 160/6 chasing 159", {"score": 160})) == {6.0, 159.0}


# ----------------------------------------------------------------------------- the LLM fallback path

def test_no_key_means_template(monkeypatch):
    monkeypatch.setattr(client, "_env", lambda name: None)  # no key...
    monkeypatch.setattr(client, "CACHE", Path("does-not-exist"))  # ...and nothing cached
    text, source = texts._rewrite("sys", "Plain 16 off 6.", {"a": 16, "b": 6})
    assert (text, source) == ("Plain 16 off 6.", "template")


def test_llm_text_with_invented_number_is_rejected(monkeypatch):
    calls = []
    monkeypatch.setattr(client, "available", lambda: True)
    monkeypatch.setattr(client, "complete", lambda s, p: calls.append(p) or "India win 99% easily.")
    text, source = texts._rewrite("sys", "India win 38%.", {"win": 38})
    assert source == "template" and text == "India win 38%." and len(calls) == 2  # retried once


def test_llm_text_that_passes_the_guard_is_used(monkeypatch):
    monkeypatch.setattr(client, "available", lambda: True)
    monkeypatch.setattr(client, "complete", lambda s, p: "It's 38% for India now, and it's slipping.")
    assert texts._rewrite("sys", "India win 38%.", {"win": 38}) == ("It's 38% for India now, and it's slipping.", "llm")


def test_rate_limit_waits_then_falls_back_to_groq(tmp_path, monkeypatch):
    import httpx
    monkeypatch.setattr(client, "CACHE", tmp_path)
    monkeypatch.setattr(client, "_env", lambda name: "k" if name.endswith("_KEY") else None)
    waits = []
    monkeypatch.setattr(client.time, "sleep", waits.append)

    def limited(*a):
        req = httpx.Request("POST", "https://x")
        raise httpx.HTTPStatusError("429", request=req, response=httpx.Response(429, headers={"retry-after": "7"}, request=req))

    monkeypatch.setattr(client, "_gemini", limited)
    monkeypatch.setattr(client, "_groq", lambda *a: "from groq")
    assert client.complete("s", "p") == "from groq"
    assert waits == [7.0, 7.0]  # waited the server's Retry-After before each retry
    assert json.loads(next(tmp_path.iterdir()).read_text())["provider"] == "groq"


def test_cache_hit_needs_no_key(tmp_path, monkeypatch):
    monkeypatch.setattr(client, "CACHE", tmp_path)
    monkeypatch.setattr(client, "_env", lambda name: None)
    import hashlib
    h = hashlib.sha256(json.dumps(["s", "p"]).encode()).hexdigest()[:24]
    (tmp_path / f"{h}.json").write_text(json.dumps({"text": "cached"}))
    assert client.complete("s", "p") == "cached"
    assert client.complete("s", "other") is None


# ----------------------------------------------------------------------------- committed files

def test_all_files_exist_and_are_small():
    names = ["match.json", "forks.json", "decisions.json", "reveals.json", "death.json",
             "narration.json", "explain.json", "xi.json"]
    assert sum((DATA / n).stat().st_size for n in names) < 5 * 1024 * 1024


def test_committed_narration_is_clean():
    for item in load("narration.json").values():
        assert numbers_ok(item["text"], item["facts"]), item
        assert numbers_ok(item["headline"], item["headline_facts"]), item


def test_committed_explain_text_is_clean():
    for moment in load("explain.json")["moments"].values():
        for item in moment.values():
            assert numbers_ok(item["text"], item["facts"]), item


def test_every_fork_has_narration_and_a_baseline():
    forks, narr = load("forks.json"), load("narration.json")
    for fid, f in forks["forks"].items():
        assert fid in narr and f["baseline"] in forks["baselines"]
        assert abs(sum(f["win"].values()) + f["tie"] - 1) < 1e-3


def test_worm_matches_baselines():
    """Same n and seed: the worm value at an over's first ball equals that baseline."""
    m, forks = load("match.json"), load("forks.json")
    for bid, b in forks["baselines"].items():
        row = m["worm"][str(b["innings"])][b["start"]["delivery"]]
        assert row[m["teams"].index("India")] == pytest.approx(b["win"]["India"], abs=1e-4), bid


def test_reveals_are_separate_and_complete():
    dec, rev = load("decisions.json"), load("reveals.json")
    assert all("actual" not in json.dumps(d) for d in dec)  # no spoilers in the question file
    forks = load("forks.json")
    for d in dec:
        r = rev[d["id"]]
        assert r["actual"] in {o["name"] for o in d["options"]}
        for name, fid in r["options"].items():
            assert fid in forks["forks"] or fid in forks["baselines"]


def test_captains_call_at_the_20th_is_nawaz_or_a_part_timer():
    d = next(d for d in load("decisions.json") if d["id"] == "2-o20-bowler")
    names = {o["name"] for o in d["options"]}
    assert "Mohammad Nawaz" in names
    assert not names & {"Shaheen Shah Afridi", "Naseem Shah", "Haris Rauf", "Shadab Khan"}  # all bowled out
    assert load("reveals.json")["2-o20-bowler"]["actual"] == "Mohammad Nawaz"


# ----------------------------------------------------------------------------- decision helpers

def test_bowler_figures_match_the_scorecard(demo_match):
    f = bowler_figures(demo_match, 2, len(demo_match.innings_no(2).balls))
    assert (f["Mohammad Nawaz"]["runs"], f["Mohammad Nawaz"]["wickets"]) == (42, 2)  # 4-0-42-2
    assert (f["Haris Rauf"]["runs"], f["Haris Rauf"]["wickets"]) == (36, 2)          # 4-0-36-2


def test_bowled_out_bowlers_are_not_options(demo_match):
    st = state_at(demo_match, 2, over=20)
    opts = bowler_options(st, 20, demo_match)
    assert "Haris Rauf" not in opts and "Mohammad Nawaz" in opts


def test_aliases_and_ordinals():
    assert {"virat", "kohli", "king kohli"} <= set(aliases("V Kohli"))
    assert [ordinal(n) for n in (1, 2, 3, 11, 19, 20, 21)] == ["1st", "2nd", "3rd", "11th", "19th", "20th", "21st"]
