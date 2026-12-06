import json
from pathlib import Path

import pytest

from app.data.models import MatchTimeline

TESTS = Path(__file__).parent
ROOT = TESTS.parents[1]


def _load(path: Path) -> MatchTimeline:
    return MatchTimeline.model_validate(json.loads(path.read_text(encoding="utf-8")))


@pytest.fixture(scope="session")
def mini_match() -> MatchTimeline:
    """India's chase, overs 14-20 (committed fixture, no network)."""
    return _load(TESTS / "fixtures" / "mini_match.json")


@pytest.fixture(scope="session")
def demo_match() -> MatchTimeline:
    """The full committed demo match."""
    return _load(ROOT / "data" / "processed" / "ind_pak_2022.json")
