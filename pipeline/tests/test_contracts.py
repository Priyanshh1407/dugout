"""Guards against drift between the pipeline, the committed data and the frontend."""

import json

import pytest

from app.data.models import MatchTimeline
from tests.conftest import ROOT

SCHEMA = ROOT / "web" / "src" / "types" / "match.schema.json"
DEMO = ROOT / "data" / "processed" / "ind_pak_2022.json"
RAW_DEMO = ROOT / "data" / "raw" / "t20s" / "1298150.json"


def test_frontend_schema_matches_pydantic_model():
    """If this fails: run `.\\tasks.ps1 types` (or `make types`) and commit the result."""
    committed = json.loads(SCHEMA.read_text(encoding="utf-8"))
    assert committed == MatchTimeline.model_json_schema()


def test_committed_demo_json_validates():
    MatchTimeline.model_validate_json(DEMO.read_text(encoding="utf-8"))


@pytest.mark.slow
@pytest.mark.skipif(not RAW_DEMO.exists(), reason="raw Cricsheet data not downloaded")
def test_rebuild_from_raw_matches_committed_json():
    """The committed demo JSON is exactly what the builder produces (no hand edits)."""
    from app.data.cricsheet import build_timeline

    rebuilt = build_timeline(json.loads(RAW_DEMO.read_text(encoding="utf-8")), "1298150")
    committed = MatchTimeline.model_validate_json(DEMO.read_text(encoding="utf-8"))
    assert rebuilt == committed
