#!/usr/bin/env bash
# Same tasks as the Makefile / tasks.ps1, for Git Bash on Windows (no `make`), macOS and Linux.
#   ./tasks.sh test | test-slow | e2e | data | corpus | fit | backtest | precompute | types | dev
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ -x "$root/pipeline/.venv/Scripts/python.exe" ]]; then
  py="$root/pipeline/.venv/Scripts/python.exe"   # Windows venv
else
  py="$root/pipeline/.venv/bin/python"           # macOS / Linux venv
fi

needs_py() {
  if ! "$py" -c "import pytest, pandas, pydantic" 2>/dev/null; then
    echo "pipeline venv is missing or its packages aren't installed. Set it up (see README):" >&2
    echo "  cd pipeline && python -m venv .venv && source .venv/Scripts/activate && pip install -r requirements.txt" >&2
    exit 1
  fi
}
case "${1:-}" in test|test-slow|data|corpus|fit|backtest|precompute|types) needs_py ;; esac

case "${1:-}" in
  test)
    (cd "$root/pipeline" && "$py" -m pytest -q)
    (cd "$root/web" && npm test && npm run typecheck && npm run lint) ;;
  test-slow) (cd "$root/pipeline" && "$py" -m pytest -q -m slow) ;;
  e2e)       (cd "$root/web" && npm run e2e) ;;
  data)      (cd "$root/pipeline" && "$py" -m scripts.build_match --fixture) ;;
  corpus)    (cd "$root/pipeline" && "$py" -m scripts.build_corpus) ;;
  fit)       (cd "$root/pipeline" && "$py" -m scripts.fit) ;;
  backtest)  (cd "$root/pipeline" && "$py" -m scripts.backtest) ;;
  precompute) (cd "$root/pipeline" && "$py" -m scripts.precompute) ;;
  types)     (cd "$root/pipeline" && "$py" -m scripts.export_schema) && (cd "$root/web" && npm run types:gen) ;;
  dev)       (cd "$root/web" && npm run dev) ;;
  *) echo "usage: ./tasks.sh {test|test-slow|e2e|data|corpus|fit|backtest|precompute|types|dev}" >&2; exit 2 ;;
esac
