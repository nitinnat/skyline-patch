from datetime import UTC, datetime

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import make_url, text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.config import settings
from app.db import Base
from app.deps import get_now, get_session
from app.main import app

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

    app.dependency_overrides[get_session] = get_request_session
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        yield client
    del app.dependency_overrides[get_session]
