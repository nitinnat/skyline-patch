from datetime import UTC, datetime, timedelta

import httpx
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import make_url, text, update
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.catalogue.lookup import NOTES
from app.catalogue.router import PLANTS
from app.config import settings
from app.db import Base, SessionLocal
from app.deps import get_http, get_now, get_session
from app.garden.router import PLACES
from app.gate import REQUEST_HEADER
from app.local_tls import ensure_local_tls
from app.main import app
from app.models import (
    Area, CareLog, CareProfile, Category, Garden, LaptopBrowser, LogAction, Plant, Pot, PotSize, Stage, Sun,
)
from app.outside import INATURALIST, OPEN_METEO, WIKIPEDIA
from app.pairing.access import INGRESS_HEADER, KEY_HEADER, codes, laptop_cookie, token_hash
from app.towns.lookup import get_towns
from app.weather.router import TIMEZONES
from app.weather.service import current_cache, retry_at
from tests.fakes import HANDLERS, TOWNS, WEATHER_HOST, forecast, open_meteo, refuse

DEFAULT_NOW = datetime(2026, 1, 15, 18, 0, tzinfo=UTC)
INGRESS_SECRET = "test-ingress-secret"  # noqa: S105  # a test stand-in, never a real secret
LAPTOP = f"local {INGRESS_SECRET}"
# Test stand-ins for the two halves of the laptop's rights, never real secrets.
LAPTOP_TOKEN = "test-laptop-token"  # noqa: S105
LAPTOP_KEY = "test-laptop-key"

assert make_url(settings.test_database_url).database.startswith("garden_test")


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
def forget_process_state():
    retry_at.clear()
    current_cache.clear()
    codes.__init__()
    for budget in (OPEN_METEO, INATURALIST, WIKIPEDIA):
        budget.__init__()
    for lookups in (PLACES, PLANTS, TIMEZONES, NOTES):
        lookups.kept.clear()


@pytest.fixture(autouse=True)
def fictional_towns():
    app.dependency_overrides[get_towns] = lambda: TOWNS
    yield
    del app.dependency_overrides[get_towns]


@pytest.fixture
def tls_dir(tmp_path_factory, monkeypatch):
    directory, ca_dir = tmp_path_factory.mktemp("tls"), tmp_path_factory.mktemp("ca")
    ensure_local_tls(ca_dir, directory, ["garden-laptop.local", "192.168.1.30"], DEFAULT_NOW)
    monkeypatch.setattr(settings, "tls_dir", directory)
    monkeypatch.setattr(settings, "ca_dir", ca_dir)
    monkeypatch.setattr(settings, "lan_hosts", "garden-laptop.local,192.168.1.30")
    return directory


@pytest.fixture(autouse=True)
def media_dir(tmp_path, monkeypatch):
    """Nothing a test uploads reaches the real media volume, and `/media` serves what the test stored."""
    monkeypatch.setattr(settings, "media_dir", tmp_path)
    return tmp_path


@pytest.fixture
def set_now():
    def set_now(dt: datetime) -> None:
        app.dependency_overrides[get_now] = app.state.clock = lambda: dt

    set_now(DEFAULT_NOW)
    yield set_now
    del app.dependency_overrides[get_now]
    app.state.clock = get_now


@pytest.fixture
async def client(session, set_now):
    app.state.ingress_secret = INGRESS_SECRET
    app.state.sessions = lambda: AsyncSession(session.bind, expire_on_commit=False)

    async def get_request_session():
        async with AsyncSession(session.bind, expire_on_commit=False) as request_session:
            yield request_session

    async def get_mock_http():
        async with httpx.AsyncClient(transport=httpx.MockTransport(open_meteo)) as http:
            yield http

    opened_at = DEFAULT_NOW

    async def opened_just_now(_request: httpx.Request) -> None:
        """This client is the owner's browser, opened with bin/open-game a moment ago wherever a test puts the clock,
        so a test that jumps a season ahead is still the laptop. tests/test_laptop.py covers a browser that lapses."""
        nonlocal opened_at
        now = app.state.clock()
        if now == opened_at:
            return
        async with app.state.sessions() as opening:
            await opening.execute(update(LaptopBrowser).where(LaptopBrowser.token_hash == token_hash(LAPTOP_TOKEN))
                                  .values(created_at=now, last_seen=now))
            await opening.commit()
        opened_at = now

    session.add(LaptopBrowser(token_hash=token_hash(LAPTOP_TOKEN), key_hash=token_hash(LAPTOP_KEY),
                              name="Chrome on Mac", created_at=DEFAULT_NOW, last_seen=DEFAULT_NOW))
    await session.commit()
    overrides = {get_session: get_request_session, get_http: get_mock_http}
    app.dependency_overrides.update(overrides)
    transport = ASGITransport(app=app)
    async with AsyncClient(
        transport=transport, base_url="http://localhost",
        headers={INGRESS_HEADER: LAPTOP, REQUEST_HEADER: "1", KEY_HEADER: LAPTOP_KEY},
        cookies={laptop_cookie("localhost"): LAPTOP_TOKEN}, event_hooks={"request": [opened_just_now]},
    ) as client:
        yield client
    for dependency in overrides:
        del app.dependency_overrides[dependency]
    app.state.ingress_secret, app.state.sessions = None, SessionLocal


@pytest.fixture
async def failing_client(client):
    """For a route that is meant to fail: the error becomes a 500 answer, and the request's session is closed,
    instead of the exception reaching the test with the session left open."""
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(
        transport=transport, base_url="http://localhost", headers=client.headers, cookies=client.cookies,
        event_hooks=client.event_hooks,
    ) as failing:
        yield failing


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


@pytest.fixture
async def tender_pots(session, area, pot, plant, frosty_http) -> list[int]:
    """Three pots of basil on a frosty night, so each one opens a Protect quest."""
    ids = [pot.id]
    for x in (1, 2):
        other = Pot(area_id=area.id, x=x, y=0, size=PotSize.M, created_at=DEFAULT_NOW)
        session.add(other)
        await session.flush()
        session.add(Plant(pot_id=other.id, care_profile_id=plant.care_profile_id, name="basil", stage=Stage.growing))
        ids.append(other.id)
    await session.commit()
    return ids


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
