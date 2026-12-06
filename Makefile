PY ?= pipeline/.venv/bin/python
ifeq ($(OS),Windows_NT)
PY = pipeline/.venv/Scripts/python.exe
endif

.PHONY: setup test test-slow e2e data corpus fit backtest precompute types dev

setup:
	cd pipeline && python -m venv .venv && $(abspath $(PY)) -m pip install -r requirements.txt
	cd web && npm ci && npx playwright install --with-deps chromium

test:
	cd pipeline && $(abspath $(PY)) -m pytest -q
	cd web && npm test && npm run typecheck && npm run lint

test-slow:
	cd pipeline && $(abspath $(PY)) -m pytest -q -m slow

e2e:
	cd web && npm run e2e

data:
	cd pipeline && $(abspath $(PY)) -m scripts.build_match --fixture

corpus:
	cd pipeline && $(abspath $(PY)) -m scripts.build_corpus

fit:
	cd pipeline && $(abspath $(PY)) -m scripts.fit

backtest:
	cd pipeline && $(abspath $(PY)) -m scripts.backtest

precompute:
	cd pipeline && $(abspath $(PY)) -m scripts.precompute

types:
	cd pipeline && $(abspath $(PY)) -m scripts.export_schema
	cd web && npm run types:gen

dev:
	cd web && npm run dev
