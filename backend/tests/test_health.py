import asyncio
import logging

from app import main
from app.deps import get_session
from app.main import NoQueryStrings, app


async def test_health(client):
    r = await client.get("/api/health")
    assert r.status_code == 200 and r.json() == {"status": "ok"}


async def test_health_says_when_the_database_is_down(client, caplog):
    class Down:
        async def execute(self, statement):
            raise OSError("connection refused")

    app.dependency_overrides[get_session] = Down

    r = await client.get("/api/health")

    assert r.status_code == 503 and r.json() == {"detail": "The database cannot be reached."}
    assert "[health]" in caplog.text and "connection refused" in caplog.text


async def test_the_certificate_check_goes_on_after_a_failure_of_any_kind(monkeypatch, caplog):
    checks = []

    def renew() -> str:
        checks.append(len(checks))
        if len(checks) == 1:
            raise RuntimeError("the disk is full")
        return "secret"

    monkeypatch.setattr(main, "TLS_CHECK_SECONDS", 0)
    monkeypatch.setattr(main, "renew_tls", renew)
    checking = asyncio.create_task(main.keep_tls_current())
    async with asyncio.timeout(5):
        while len(checks) < 2 and not checking.done():  # noqa: ASYNC110  # renew runs on a worker thread, which cannot set an asyncio.Event
            await asyncio.sleep(0.01)
    checking.cancel()

    assert len(checks) >= 2
    assert "[local_tls] renewal check failed" in caplog.text and "the disk is full" in caplog.text


def test_access_log_lines_leave_out_query_strings():
    record = logging.LogRecord("uvicorn.access", logging.INFO, "", 0, '%s - "%s %s HTTP/%s" %d', (
        "172.18.0.3:5000", "GET", "/api/timezone?lat=40.0&lon=-100.0", "1.1", 200), None)

    assert NoQueryStrings().filter(record) and record.getMessage() == '172.18.0.3:5000 - "GET /api/timezone HTTP/1.1" 200'
