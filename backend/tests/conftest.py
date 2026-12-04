from datetime import UTC, datetime, timedelta

import httpx
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import make_url, text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.config import settings
from app.db import Base
from app.deps import get_http, get_now, get_profile_client, get_session
from app.main import app, media
from app.models import Area, CareLog, CareProfile, Category, Garden, LogAction, Plant, Pot, PotSize, Stage, Sun
from app.weather.service import current_cache, retry_at
from tests.fakes import HANDLERS, VALID, WEATHER_HOST, FakeClient, forecast, open_meteo, refuse

DEFAULT_NOW = datetime(2026, 1, 15, 18, 0, tzinfo=UTC)

assert make_url(settings.test_database_url).database == "garden_test"


@pytest.fixture(scope="session")
async def engine():
    engine = create_async_engine(settings.test_database_url)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    await engine.dispose()


@pytest.fixture
async def session(engine):
    async with AsyncSession(engine, expire_on_commit=False) as session:
        yield session
    tables = ", ".join(f'"{name}"' for name in Base.metadata.tables)
    if tables:
        async with engine.begin() as conn:
            await conn.execute(text(f"TRUNCATE {tables} RESTART IDENTITY"))


@pytest.fixture(autouse=True)
def forget_failed_fetches():
    retry_at.clear()
    current_cache.clear()


@pytest.fixture(autouse=True)
def media_dir(tmp_path, monkeypatch):
    """Nothing a test uploads reaches the real media volume, and `/media` serves what the test stored."""
    monkeypatch.setattr(settings, "media_dir", tmp_path)
    monkeypatch.setattr(media, "directory", tmp_path)
    monkeypatch.setattr(media, "all_directories", [tmp_path])
    return tmp_path


@pytest.fixture
def set_now():
    def set_now(dt: datetime) -> None:
        app.dependency_overrides[get_now] = lambda: dt

    set_now(DEFAULT_NOW)
    yield set_now
    del app.dependency_overrides[get_now]


@pytest.fixture
async def client(session, set_now):
    async def get_request_session():
        async with AsyncSession(session.bind, expire_on_commit=False) as request_session:
            yield request_session

    async def get_mock_http():
        async with httpx.AsyncClient(transport=httpx.MockTransport(open_meteo)) as http:
            yield http

    profile_client = FakeClient(result=VALID)
    overrides = {get_session: get_request_session, get_http: get_mock_http, get_profile_client: lambda: profile_client}
    app.dependency_overrides.update(overrides)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        yield client
    for dependency in overrides:
        del app.dependency_overrides[dependency]


@pytest.fixture
def failing_profile_client(client):
    profile_client = FakeClient(error=RuntimeError("no key"))
    app.dependency_overrides[get_profile_client] = lambda: profile_client
    return profile_client


@pytest.fixture
def set_weather(monkeypatch):
    """Changes single days of the shared transport's forecast, as field={days from today: value}.
    The app caches weather for three hours, so call it before the first request or move the clock on."""

    def set_weather(**overrides: dict[int, float | None]) -> None:
        monkeypatch.setitem(HANDLERS, WEATHER_HOST, forecast(**overrides))

    return set_weather


@pytest.fixture
def frosty_http(set_weather):
    set_weather(temp_min_f={1: 28.0})


@pytest.fixture
def failing_http(monkeypatch):
    monkeypatch.setitem(HANDLERS, WEATHER_HOST, refuse)


@pytest.fixture
async def garden(session):
    garden = Garden(name="Test Garden", latitude=40.0, longitude=-100.0, timezone="America/Chicago", coins=0)
    session.add(garden)
    await session.commit()
    return garden


@pytest.fixture
async def area(session, garden):
    area = Area(garden_id=garden.id, name="Balcony", width_ft=10, depth_ft=3, sun=Sun.SE, rain_reaches=True, sort_order=0)
    session.add(area)
    await session.commit()
    return area


@pytest.fixture
async def pot(session, area):
    pot = Pot(area_id=area.id, x=0, y=0, size=PotSize.M, created_at=DEFAULT_NOW)
    session.add(pot)
    await session.commit()
    return pot


@pytest.fixture
async def other_pot(session, area, pot):
    other_pot = Pot(area_id=area.id, x=1, y=0, size=PotSize.M, created_at=DEFAULT_NOW)
    session.add(other_pot)
    await session.commit()
    return other_pot


@pytest.fixture
async def plant(session, pot):
    profile = CareProfile(
        species_key="basil",
        display_name="Basil",
        category=Category.leafy_herb,
        water_interval_days=3,
        min_temp_f=40,
        max_temp_f=95,
        max_wind_mph=30,
        details={},
        needs_review=False,
    )
    session.add(profile)
    await session.flush()
    plant = Plant(pot_id=pot.id, care_profile_id=profile.id, name="basil", stage=Stage.growing)
    session.add(plant)
    await session.commit()
    return plant


async def add_log(session, pot: Pot, action: LogAction, before: timedelta) -> None:
    session.add(CareLog(garden_id=1, pot_id=pot.id, action=action, created_at=DEFAULT_NOW - before))
    await session.commit()


@pytest.fixture
async def watered_yesterday(session, pot):
    await add_log(session, pot, LogAction.watered, timedelta(days=1))


@pytest.fixture
async def watered_two_days_ago(session, pot):
    await add_log(session, pot, LogAction.watered, timedelta(days=2))


@pytest.fixture
async def soil_wet_today(session, pot):
    await add_log(session, pot, LogAction.soil_wet, timedelta(hours=2))


@pytest.fixture
async def sheltered_pot(session, pot):
    """Sheltered two days ago: Bring back out is not offered on the day a pot was sheltered."""
    pot.sheltered = True
    await add_log(session, pot, LogAction.sheltered, timedelta(days=2))
    return pot
