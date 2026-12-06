"""One thin wrapper around the LLM: Gemini first, Groq as the fallback.

- 8 s timeout and one retry per provider; after a rate limit (429) or overload (503)
  it waits (the server's Retry-After, at most 30 s) before retrying.
- A disk cache keyed by a hash of the prompt, so re-running precompute costs nothing and
  gives the same text (and the committed text never changes by accident).
- Optional by design: with no key (GEMINI_API_KEY / GROQ_API_KEY in the environment or
  in the repo's .env) `complete()` returns None and every caller uses its template.
  The demo never depends on a live call.
"""

from __future__ import annotations

import hashlib
import json
import os
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[3]
CACHE = ROOT / "data" / "processed" / "ai_cache"
TIMEOUT = 8.0


def _env(name: str) -> str | None:
    if name in os.environ:  # set in the shell, even to "" (GEMINI_API_KEY= turns Gemini off)
        return os.environ[name] or None
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            if line.startswith(f"{name}=") and line.split("=", 1)[1].strip():
                return line.split("=", 1)[1].strip()
    return None


def gemini_model() -> str:
    return _env("GEMINI_MODEL") or "gemini-3.5-flash-lite"


def groq_model() -> str:
    return _env("GROQ_MODEL") or "openai/gpt-oss-120b"


def available() -> bool:
    return bool(_env("GEMINI_API_KEY") or _env("GROQ_API_KEY"))


def _gemini(system: str, prompt: str, max_tokens: int) -> str:
    r = httpx.post(
        f"https://generativelanguage.googleapis.com/v1beta/models/{gemini_model()}:generateContent",
        headers={"x-goog-api-key": _env("GEMINI_API_KEY")},
        json={"systemInstruction": {"parts": [{"text": system}]},
              "contents": [{"role": "user", "parts": [{"text": prompt}]}],
              "generationConfig": {"maxOutputTokens": max_tokens, "temperature": 0.4}},
        timeout=TIMEOUT)
    r.raise_for_status()
    parts = r.json()["candidates"][0]["content"]["parts"]
    return "".join(p.get("text", "") for p in parts).strip()


def _groq(system: str, prompt: str, max_tokens: int) -> str:
    r = httpx.post(
        "https://api.groq.com/openai/v1/chat/completions",
        headers={"Authorization": f"Bearer {_env('GROQ_API_KEY')}"},
        json={"model": groq_model(), "max_tokens": max_tokens + 600, "temperature": 0.4,
              "reasoning_effort": "low",  # gpt-oss reasoning counts against max_tokens
              "messages": [{"role": "system", "content": system}, {"role": "user", "content": prompt}]},
        timeout=TIMEOUT)
    r.raise_for_status()
    return r.json()["choices"][0]["message"]["content"].strip()


def _retry_after(resp: httpx.Response) -> float:
    """Seconds to wait after a 429/503: the server's Retry-After if it gives one, capped at 30."""
    try:
        return min(float(resp.headers.get("retry-after", "")), 30.0)
    except ValueError:
        return 10.0


def complete(system: str, prompt: str, max_tokens: int = 400) -> str | None:
    """The model's text (from cache if seen before), or None if no key / every provider failed."""
    h = hashlib.sha256(json.dumps([system, prompt]).encode()).hexdigest()[:24]
    path = CACHE / f"{h}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))["text"]
    providers = [(n, f) for n, f, k in (("gemini", _gemini, "GEMINI_API_KEY"), ("groq", _groq, "GROQ_API_KEY"))
                 if _env(k)]
    for name, call in providers:
        for _attempt in range(2):  # one retry
            try:
                text = call(system, prompt, max_tokens)
            except httpx.HTTPStatusError as e:
                code = e.response.status_code
                print(f"  {name} failed (HTTP {code})")
                if code in (429, 503):  # rate limit / overloaded: wait it out, then retry once
                    time.sleep(_retry_after(e.response))
                continue
            except (httpx.HTTPError, KeyError, IndexError) as e:
                print(f"  {name} failed ({type(e).__name__}: {str(e)[:80]})")
                continue
            if text:
                CACHE.mkdir(parents=True, exist_ok=True)
                path.write_text(json.dumps({"provider": name, "text": text}), encoding="utf-8", newline="\n")
                return text
    return None
