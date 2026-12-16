from datetime import date, datetime, time, timedelta

from sqlalchemy import select

from app.models import OwnedDecoration
from app.moths.models import MothSheet, NightHour
from app.weather.client import HourWeather
from tests.conftest import DEFAULT_NOW

TODAY = date(2026, 1, 15)


def at(day: int, hour: int) -> datetime:
    return datetime.combine(TODAY + timedelta(days=day), time(hour))


def hours(days: range, temp: float = 50.0) -> list[HourWeather]:
    return [HourWeather(at(day, hour), temp, 5.0) for day in days for hour in range(24)]


async def kept(session) -> list[datetime]:
    return list(await session.scalars(select(NightHour.at).order_by(NightHour.at)))


async def sheet(session, garden, since: date | None = None, x: int | None = 12) -> None:
    session.add(OwnedDecoration(garden_id=garden.id, item_key="moth_sheet", x=x, y=None if x is None else 20))
    if since:
        session.add(MothSheet(garden_id=garden.id, since=since))
    await session.commit()


async def test_a_fetch_keeps_the_evening_and_night_hours_past_and_ahead(client, session, garden, set_weather):
    set_weather(hours=hours(range(-40, 5)))

    assert (await client.get("/api/outlook")).status_code == 200

    stored = await kept(session)
    assert stored[0] == datetime.combine(TODAY - timedelta(days=30), time(0))
    assert stored[-1] == at(3, 23)
    assert at(-2, 15) in stored and at(-1, 8) in stored
    assert at(-2, 9) not in stored and at(-2, 14) not in stored


async def test_a_later_fetch_corrects_an_hour_it_kept(client, session, garden, set_weather, set_now):
    set_weather(hours=hours(range(-2, 4)))
    await client.get("/api/outlook")
    set_weather(hours=hours(range(-2, 4), temp=61.0))
    set_now(DEFAULT_NOW + timedelta(hours=4))

    await client.get("/api/outlook")

    assert await session.scalar(select(NightHour.temp_f).where(NightHour.at == at(-1, 22))) == 61.0


async def test_moving_the_garden_forgets_the_night_hours(client, session, garden, set_weather):
    set_weather(hours=hours(range(-2, 4)))
    await client.get("/api/outlook")

    assert (await client.patch("/api/garden", json={"latitude": 41.0})).status_code == 200

    assert await kept(session) == []


async def test_no_sheet_out_is_not_found(client, session, garden):
    await sheet(session, garden, x=None)

    assert (await client.get("/api/farm/moth-sheet")).status_code == 404
    assert await session.scalar(select(MothSheet.since)) is None


async def test_a_placed_sheet_goes_out_from_the_evening_it_is_first_read(client, session, garden):
    await sheet(session, garden)

    first = (await client.get("/api/farm/moth-sheet")).json()

    assert first["since"] == TODAY.isoformat()
    assert await session.scalar(select(MothSheet.since)) == TODAY


async def test_the_sheet_reads_the_night_hours_from_the_evening_it_was_bought(client, session, garden, set_weather):
    set_weather(hours=hours(range(-5, 4)))
    await client.get("/api/outlook")
    await sheet(session, garden, TODAY - timedelta(days=2))

    read = (await client.get("/api/farm/moth-sheet")).json()

    assert read["since"] == "2026-01-13"
    assert read["hours"][0] == {"at": "2026-01-13T15:00:00", "temp_f": 50.0, "gust_mph": 5.0}
    assert read["hours"][-1]["at"] == "2026-01-18T23:00:00"


async def test_a_sheet_out_for_weeks_reads_the_last_fortnight(client, session, garden):
    await sheet(session, garden, TODAY - timedelta(days=60))

    read = (await client.get("/api/farm/moth-sheet")).json()

    assert read == {"since": "2026-01-01", "hours": []}
