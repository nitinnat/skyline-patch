import json
from datetime import date
from pathlib import Path

import pytest

from app.season import Season, season_on

# The same cases as the front end's `world/seasonCases.json`, so both sides name the same season on the same day.
CASES = json.loads((Path(__file__).parent / "fixtures" / "season_cases.json").read_text())


@pytest.mark.parametrize("case", CASES, ids=lambda case: f"{case['date']}@{case['latitude']}")
def test_the_season_matches_the_front_end(case):
    assert season_on(date.fromisoformat(case["date"]), case["latitude"]) is Season(case["season"])
