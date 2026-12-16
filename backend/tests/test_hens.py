from datetime import date, timedelta

import pytest
from sqlalchemy import select

from app.hens.models import Coop
from app.hens.service import HOLDS, SOURCE, day_length, laid
from app.models import OwnedDecoration
from tests.conftest import DEFAULT_NOW
from tests.test_harvests import grow, harvest
from tests.test_kitchen_book import make
from tests.test_larder import larder
from tests.test_undo import undo

TODAY = date(2026, 1, 15)
FULL = 4 * 24 / 26


@pytest.mark.parametrize(
    ("latitude", "day", "hours"),
    [(40, date(2026, 6, 21), 15.0), (40, date(2026, 12, 21), 9.3), (0, date(2026, 3, 20), 12.1),
     (-40, date(2026, 12, 21), 15.0), (70, date(2026, 6, 21), 24), (70, date(2026, 12, 21), 0)],
)
def test_day_length_follows_the_latitude_and_the_season(latitude, day, hours):
    assert day_length(latitude, day) == pytest.approx(hours, abs=0.1)


def test_four_hens_lay_in_full_from_14_hours_of_light_and_less_in_step_below_it():
    assert [laid(hours) for hours in (0, 7, 14, 16, 24)] == pytest.approx([0, FULL / 2, FULL, FULL, FULL])


@pytest.fixture
async def henhouse(session, garden):
    session.add(OwnedDecoration(garden_id=garden.id, item_key="henhouse", x=12, y=20))
    await session.commit()


async def started(session, garden, back: int, eggs: float = 0) -> None:
    session.add(Coop(garden_id=garden.id, since=TODAY - timedelta(days=back), eggs=eggs))
    await session.commit()


async def test_no_eggs_until_a_henhouse_is_placed(client, session, garden):
    session.add(OwnedDecoration(garden_id=garden.id, item_key="henhouse"))
    await session.commit()

    assert (await client.get("/api/farm/henhouse")).status_code == 404
    assert (await client.post("/api/farm/henhouse/collect")).status_code == 404


async def test_a_new_coop_starts_empty_today_and_reports_todays_light(client, session, garden, henhouse):
    read = (await client.get("/api/farm/henhouse")).json()

    hours = day_length(40, TODAY)
    assert read == {"eggs": 0, "holds": HOLDS, "collected": 0, "hens": 4, "daylight": pytest.approx(hours),
                    "daily": pytest.approx(laid(hours)), "steady_hours": 14, "source": SOURCE}
    assert DEFAULT_NOW.date() == TODAY and await session.scalar(select(Coop.since)) == TODAY


async def test_eggs_build_by_each_days_own_light_and_only_once(client, session, garden, henhouse, caplog):
    caplog.set_level("INFO", logger="app")
    await started(session, garden, 2)

    first = (await client.get("/api/farm/henhouse")).json()
    again = (await client.get("/api/farm/henhouse")).json()

    expected = sum(laid(day_length(40, TODAY - timedelta(days=back))) for back in (1, 2))
    assert first["eggs"] == pytest.approx(expected) and again["eggs"] == pytest.approx(expected)
    assert 4 < expected < 2 * FULL
    assert "[tended]" in caplog.text


async def test_a_coop_left_for_weeks_fills_to_its_cap_and_loses_nothing(client, session, garden, henhouse):
    await started(session, garden, 60)

    assert (await client.get("/api/farm/henhouse")).json()["eggs"] == HOLDS


async def test_collecting_takes_whole_eggs_into_the_larder_and_leaves_the_part_laid_one(client, session, garden, henhouse):
    await started(session, garden, 0, eggs=5.6)

    took = (await client.post("/api/farm/henhouse/collect")).json()
    again = (await client.post("/api/farm/henhouse/collect")).json()

    assert (took["taken"], took["collected"], took["eggs"]) == (5, 5, pytest.approx(0.6))
    assert (again["taken"], again["collected"]) == (0, 5)
    assert await larder(client) == [{"category": "farm", "lines": [{
        "plant_key": "eggs", "name": "Eggs", "unit": "eggs", "count": 5,
        "first_picked": TODAY.isoformat(), "last_picked": TODAY.isoformat(), "plant": None,
    }]}]


async def test_eggs_make_pickled_eggs_and_never_count_as_overdrawn(client, session, garden, pot, henhouse):
    await started(session, garden, 0, eggs=HOLDS)
    assert (await make(client, "pickled-eggs", "eggs")).status_code == 409
    await client.post("/api/farm/henhouse/collect")

    made = await make(client, "pickled-eggs", "eggs")

    assert made.status_code == 201, made.text
    assert await larder(client) == [{"category": "farm", "lines": [{
        "plant_key": "eggs", "name": "Eggs", "unit": "eggs", "count": 0,
        "first_picked": TODAY.isoformat(), "last_picked": TODAY.isoformat(), "plant": None,
    }]}]
    assert (await make(client, "frozen-eggs", "eggs")).status_code == 409
    [jar] = (await client.get("/api/kitchen/pantry")).json()
    assert (jar["name"], jar["vessel"], jar["color"]) == ("Pickled eggs", "jar", "#efe2c6")
    page = (await client.get("/api/kitchen/book")).json()["methods"]
    assert [m["made"][0]["produce"] for m in page if m["key"] == "pickled-eggs"] == ["Eggs"]
    basil = await grow(client, pot, "basil")
    assert (await undo(client, (await harvest(client, basil)).json()["log_id"])).status_code == 200
