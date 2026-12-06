"""The number guard: AI text may only contain numbers that are in the facts it was given.

The simulator produces every number. The LLM only turns numbers into sentences. If the
text contains any number that isn't in the facts (after rounding), it is rejected: the
caller regenerates once, then falls back to a fixed template.

Cricket text is full of numbers ("the 20th over", "16 off 6", "82 not out"), so over
numbers, targets and scores have to be passed in as facts too. "T20" is a format name,
not a number, and is ignored.
"""

from __future__ import annotations

import re

WORDS = {  # "one" is left out: "no one", "one of them" are too common to treat as numbers
    "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
    "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15,
    "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19, "twenty": 20, "thirty": 30,
    "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90, "hundred": 100,
    "second": 2, "third": 3, "fourth": 4, "fifth": 5, "sixth": 6, "seventh": 7, "eighth": 8, "ninth": 9,
    "tenth": 10, "twentieth": 20, "nineteenth": 19, "eighteenth": 18, "seventeenth": 17,
    "sixteenth": 16, "fifteenth": 15, "fourteenth": 14, "half": 50,
}
# Cricket words that look like numbers but aren't counts here ("a six", "hit four", "fours").
CRICKET_SAFE = re.compile(r"\b(a|for|hit|hits|smashed|smash|another|the)\s+(six|four)\b|\b(sixes|fours)\b", re.I)
NUM = re.compile(r"(?<![\w.])(\d+(?:\.\d+)?)(?:st|nd|rd|th|%)?(?![\w.]*\d)", re.I)


def _flatten(facts) -> list[float]:
    out = []
    if isinstance(facts, dict):
        facts = facts.values()
    for v in facts:
        if isinstance(v, bool):
            continue
        if isinstance(v, (int, float)):
            out.append(float(v))
        elif isinstance(v, str):
            out += [float(x) for x in re.findall(r"\d+(?:\.\d+)?", v)]
        elif isinstance(v, (list, tuple, dict)):
            out += _flatten(v)
    return out


def numbers_in(text: str) -> list[float]:
    t = re.sub(r"\bT20I?s?\b", " ", text)
    t = re.sub(r"(\d),(\d{3})", r"\1\2", t)  # 1,000 -> 1000
    nums = [float(m) for m in NUM.findall(t)]
    words_text = CRICKET_SAFE.sub(" ", t)
    nums += [float(WORDS[w]) for w in re.findall(r"[a-z]+", words_text.lower()) if w in WORDS]
    return nums


def _matches(x: float, allowed: list[float]) -> bool:
    for f in allowed:
        if abs(x - f) < 1e-9 or round(f) == x or round(f, 1) == x or round(f, 2) == x:
            return True
    return False


def bad_numbers(text: str, facts) -> list[float]:
    allowed = _flatten(facts)
    return [x for x in numbers_in(text) if not _matches(x, allowed)]


def numbers_ok(text: str, facts) -> bool:
    return not bad_numbers(text, facts)
