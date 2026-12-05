from datetime import UTC, datetime

import pytest
from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import get_now, get_session
from app.main import app


@pytest.fixture
def request_sessions():
    sessions = []

    async def probe(session: AsyncSession = Depends(get_session), now: datetime = Depends(get_now)):
        sessions.append(session)
        return {"now": now.isoformat(), "database": session.bind.url.database}

    app.add_api_route("/probe", probe)
    yield sessions
    app.router.routes.pop()


async def test_each_request_gets_its_own_session(client, session, request_sessions):
    first = await client.get("/probe")
    await client.get("/probe")

    assert first.json()["database"].startswith("garden_test")
    assert len({id(s) for s in [session, *request_sessions]}) == 3


async def test_now_defaults_then_follows_set_now(client, set_now, request_sessions):
    assert (await client.get("/probe")).json()["now"] == "2026-01-15T18:00:00+00:00"

    set_now(datetime(2026, 1, 16, 5, 30, tzinfo=UTC))

    assert (await client.get("/probe")).json()["now"] == "2026-01-16T05:30:00+00:00"
