import logging

from app.deps import get_session
from app.main import NoQueryStrings, app


async def test_health(client):
    r = await client.get("/api/health")
    assert r.status_code == 200 and r.json() == {"status": "ok"}


async def test_health_says_when_the_database_is_down(client):
    class Down:
        async def execute(self, statement):
            raise OSError("connection refused")

    app.dependency_overrides[get_session] = Down

    r = await client.get("/api/health")

    assert r.status_code == 503 and r.json() == {"detail": "The database cannot be reached."}


def test_access_log_lines_leave_out_query_strings():
    record = logging.LogRecord("uvicorn.access", logging.INFO, "", 0, '%s - "%s %s HTTP/%s" %d', (
        "172.18.0.3:5000", "GET", "/api/timezone?lat=40.0&lon=-100.0", "1.1", 200), None)

    assert NoQueryStrings().filter(record) and record.getMessage() == '172.18.0.3:5000 - "GET /api/timezone HTTP/1.1" 200'
