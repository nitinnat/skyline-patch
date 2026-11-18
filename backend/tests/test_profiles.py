import logging

import httpx2
import pytest
from anthropic import APITimeoutError

from app.models import Category
from app.profiles.generator import ProfileData, default_profile, generate_profile, species_key
from app.profiles.service import get_or_create_profile

VALID = {"display_name": "Basil", "category": "leafy_herb", "water_interval_days": 2,
         "min_temp_f": 50, "max_temp_f": 95, "max_wind_mph": 25, "details": {"light": "full sun"}}


class FakeClient:
    def __init__(self, result=None, error=None):
        self.result = result
        self.error = error
        self.calls = 0

    async def complete(self, name: str) -> dict:
        self.calls += 1
        if self.error:
            raise self.error
        return self.result


def warnings(caplog) -> list[str]:
    return [record.getMessage() for record in caplog.records if record.levelno == logging.WARNING]


def test_species_key():
    assert species_key("  Cherry   Tomato ") == "cherry tomato"


def test_default_profile():
    assert default_profile("  basil ") == ProfileData(
        display_name="Basil",
        category=Category.generic,
        water_interval_days=3.0,
        min_temp_f=40,
        max_temp_f=95,
        max_wind_mph=30,
        details={},
    )
    assert default_profile("cherry Tomato").display_name == "Cherry Tomato"


async def test_valid_profile_is_used(caplog):
    data, review = await generate_profile("basil", FakeClient(result=VALID))
    assert review is False and data.water_interval_days == 2 and data.category is Category.leafy_herb
    assert warnings(caplog) == []


async def test_out_of_range_values_fall_back():
    data, review = await generate_profile("basil", FakeClient(result={**VALID, "water_interval_days": -1}))
    assert review is True and data == default_profile("basil")


async def test_client_error_falls_back():
    data, review = await generate_profile("basil", FakeClient(error=RuntimeError("no key")))
    assert review is True and data == default_profile("basil")


async def test_request_timeout_falls_back(caplog):
    error = APITimeoutError(request=httpx2.Request("POST", "https://api.anthropic.com/v1/messages"))
    data, review = await generate_profile("basil", FakeClient(error=error))
    assert review is True and data == default_profile("basil")
    assert len(warnings(caplog)) == 1 and "APITimeoutError" in warnings(caplog)[0]


@pytest.mark.parametrize(
    "result",
    [
        {**VALID, "water_interval_days": 31},
        {**VALID, "min_temp_f": -21},
        {**VALID, "min_temp_f": 61},
        {**VALID, "max_temp_f": 69},
        {**VALID, "max_temp_f": 121},
        {**VALID, "max_wind_mph": 9},
        {**VALID, "max_wind_mph": 61},
        {**VALID, "water_interval_days": "often"},
        {**VALID, "details": "full sun"},
        {**VALID, "category": "tree"},
        {key: value for key, value in VALID.items() if key != "max_wind_mph"},
        None,
    ],
)
async def test_invalid_answers_fall_back_with_one_warning(result, caplog):
    data, review = await generate_profile("basil", FakeClient(result=result))
    assert review is True and data == default_profile("basil")
    assert len(warnings(caplog)) == 1
    assert warnings(caplog)[0].startswith("[generate_profile]") and "\n" not in warnings(caplog)[0]


async def test_client_error_logs_one_warning_line(caplog):
    await generate_profile("basil", FakeClient(error=RuntimeError("no\nkey")))
    assert len(warnings(caplog)) == 1
    assert warnings(caplog)[0].startswith("[generate_profile]") and "\n" not in warnings(caplog)[0]


async def test_profile_reused_by_species_key(session):
    c = FakeClient(result=VALID)
    a = await get_or_create_profile(session, " Basil ", c)
    b = await get_or_create_profile(session, "basil", c)
    assert a.id == b.id and c.calls == 1


async def test_created_profile_stores_the_generated_values(session):
    profile = await get_or_create_profile(session, " Sweet  Basil ", FakeClient(result=VALID))
    assert profile.species_key == "sweet basil" and profile.needs_review is False
    assert profile.category is Category.leafy_herb and profile.water_interval_days == 2
    assert profile.details == {"light": "full sun"}


async def test_failed_generation_still_creates_a_profile_for_review(session):
    profile = await get_or_create_profile(session, "basil", FakeClient(error=RuntimeError("no key")))
    assert profile.id is not None and profile.needs_review is True
    assert profile.category is Category.generic and profile.display_name == "Basil"
