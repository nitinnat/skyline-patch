import asyncio
import os
import subprocess
import sys

import pytest
from alembic import command
from sqlalchemy import event, make_url
from sqlalchemy.ext.asyncio import create_async_engine
from starlette.concurrency import run_in_threadpool

from app.config import settings
from app.schema import CONFIG, HEAD, SCRIPTS, ensure_schema
from tests.test_migrations import BACKEND, run

URL = make_url(settings.test_database_url)
SCRATCH = URL.set(database=f"{URL.database}_schema")
SCRATCH_URL = SCRATCH.render_as_string(hide_password=False)
VERSION = "SELECT version_num FROM alembic_version"
BEHIND = SCRIPTS.get_revision(HEAD).down_revision


@pytest.fixture
async def scratch_database(monkeypatch):
    drop = f'DROP DATABASE IF EXISTS "{SCRATCH.database}" WITH (FORCE)'
    await run(settings.test_database_url, drop, f'CREATE DATABASE "{SCRATCH.database}"')
    monkeypatch.setattr(settings, "database_url", SCRATCH_URL)
    yield
    await run(settings.test_database_url, drop)


async def migrate_to(revision: str) -> None:
    await run_in_threadpool(command.upgrade, CONFIG, revision)


START = """
import asyncio
from httpx import ASGITransport, AsyncClient
from app.gate import REQUEST_HEADER
from app.main import app, lifespan
from app.pairing.access import INGRESS_HEADER

async def main():
    async with lifespan(app):
        headers = {INGRESS_HEADER: f"local {app.state.ingress_secret}", REQUEST_HEADER: "1"}
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://localhost", headers=headers) as client:
            for path in ("/api/health", "/api/garden"):
                answer = await client.get(path)
                print(path, answer.status_code, answer.json())

asyncio.run(main())
"""


def start_app(tmp_path) -> subprocess.CompletedProcess:
    env = {**os.environ, "DATABASE_URL": SCRATCH_URL, "CA_DIR": str(tmp_path / "ca"), "TLS_DIR": str(tmp_path / "tls")}
    return subprocess.run([sys.executable, "-c", START], cwd=BACKEND, env=env, capture_output=True, text=True)  # noqa: S603  # this interpreter with fixed arguments


async def test_a_database_behind_the_code_is_upgraded_on_start_and_then_healthy(scratch_database, tmp_path):
    await migrate_to(BEHIND)

    started = await asyncio.to_thread(start_app, tmp_path)

    assert started.returncode == 0, started.stderr
    assert f"[schema] upgraded {BEHIND} -> {HEAD} in " in started.stderr
    assert "/api/health 200 {'status': 'ok'}" in started.stdout
    assert await run(SCRATCH, VERSION) == [(HEAD,)]
    assert f":{SCRATCH.password}@" not in started.stderr


async def test_a_database_ahead_of_the_code_is_left_alone_and_every_route_refuses(scratch_database, tmp_path):
    await migrate_to("head")
    await run(SCRATCH, "UPDATE alembic_version SET version_num = '9999_from_newer_code'")

    started = await asyncio.to_thread(start_app, tmp_path)

    assert started.returncode == 0, started.stderr
    refusal = f"{{'detail': 'schema 9999_from_newer_code, code {HEAD}'}}"
    assert f"/api/health 503 {refusal}" in started.stdout and f"/api/garden 503 {refusal}" in started.stdout
    assert started.stderr.count("[schema] the database is at 9999_from_newer_code") == 1
    assert "Traceback" not in started.stderr
    assert await run(SCRATCH, VERSION) == [("9999_from_newer_code",)]


async def test_a_database_at_the_head_starts_without_a_lock_or_an_upgrade(scratch_database, caplog, monkeypatch):
    await migrate_to("head")
    monkeypatch.setattr(command, "upgrade", None)
    engine = create_async_engine(SCRATCH_URL)
    statements = []
    event.listen(engine.sync_engine, "before_cursor_execute", lambda *args: statements.append(args[2]))

    assert await ensure_schema(engine) is None

    await engine.dispose()
    assert "[schema]" not in caplog.text
    assert not any("advisory" in statement for statement in statements)


async def test_starts_at_the_same_moment_upgrade_once_and_neither_waits_forever(scratch_database, caplog):
    await migrate_to(BEHIND)
    engines = [create_async_engine(SCRATCH_URL) for _ in range(2)]

    async with asyncio.timeout(60):
        refusals = await asyncio.gather(*(ensure_schema(engine) for engine in engines))

    for engine in engines:
        await engine.dispose()
    assert refusals == [None, None]
    assert caplog.text.count("[schema] upgraded") == 1
    assert await run(SCRATCH, VERSION) == [(HEAD,)]
