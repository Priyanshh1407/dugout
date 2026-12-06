# Windows equivalent of the Makefile (no `make` needed).
#   .\tasks.ps1 test | test-slow | e2e | data | corpus | types | dev
param([Parameter(Mandatory)][ValidateSet("test", "test-slow", "e2e", "data", "corpus", "fit", "backtest", "precompute", "types", "dev")][string]$Task)

# Not "Stop": PowerShell 5.1 turns any native stderr line (e.g. a Vite warning) into a
# fatal error. Failures are detected from exit codes in Invoke-Step instead.
$ErrorActionPreference = "Continue"
$root = $PSScriptRoot
$py = Join-Path $root "pipeline\.venv\Scripts\python.exe"

function Invoke-Step([string]$dir, [scriptblock]$cmd) {
    Push-Location (Join-Path $root $dir)
    try { & $cmd; if ($LASTEXITCODE -ne 0) { throw "failed in $dir (exit $LASTEXITCODE)" } }
    finally { Pop-Location }
}

switch ($Task) {
    "test" {
        Invoke-Step pipeline { & $py -m pytest -q }
        Invoke-Step web { npm test; if ($LASTEXITCODE -eq 0) { npm run typecheck }; if ($LASTEXITCODE -eq 0) { npm run lint } }
    }
    "test-slow" { Invoke-Step pipeline { & $py -m pytest -q -m slow } }
    "e2e"       { Invoke-Step web { npm run e2e } }
    "data"      { Invoke-Step pipeline { & $py -m scripts.build_match --fixture } }
    "corpus"    { Invoke-Step pipeline { & $py -m scripts.build_corpus } }
    "fit"       { Invoke-Step pipeline { & $py -m scripts.fit } }
    "backtest"  { Invoke-Step pipeline { & $py -m scripts.backtest } }
    "precompute" { Invoke-Step pipeline { & $py -m scripts.precompute } }
    "types"     { Invoke-Step pipeline { & $py -m scripts.export_schema }; Invoke-Step web { npm run types:gen } }
    "dev"       { Invoke-Step web { npm run dev } }
}
