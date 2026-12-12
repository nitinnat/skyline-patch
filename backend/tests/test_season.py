import json
from datetime import date
from pathlib import Path

import pytest

from app.season import Season, plant_season, season_on

FIXTURES = Path(__file__).parent / "fixtures"
# The same cases as the front end's `world/seasonCases.json`, so both sides name the same season on the same day.
CASES = json.loads((FIXTURES / "season_cases.json").read_text())
# The same cases as the front end's `world/plantSeasonCases.json`, so a quest calls a plant bare on the days the farm
# draws it bare.
PLANT_CASES = json.loads((FIXTURES / "plant_season_cases.json").read_text())


@pytest.mark.parametrize("case", CASES, ids=lambda case: f"{case['date']}@{case['latitude']}")
def test_the_season_matches_the_front_end(case):
    assert season_on(date.fromisoformat(case["date"]), case["latitude"]) is Season(case["season"])


@pytest.mark.parametrize("case", PLANT_CASES, ids=lambda case: f"{case['date']}@{case['latitude']}#{case['plant']}")
def test_each_plant_takes_the_side_of_a_season_boundary_the_farm_draws(case):
    assert plant_season(date.fromisoformat(case["date"]), case["latitude"], case["plant"]) is Season(case["season"])
