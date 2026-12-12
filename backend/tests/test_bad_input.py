import logging

import pytest

SECRET = "Hidden fern by the gate"


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("POST", "/api/pots/{pot}/note", '{"note": "%s \\ud800"}'),
        ("PATCH", "/api/plants/{plant}", '{"name": "%s \\udfff"}'),
        ("PATCH", "/api/garden", '{"place_name": "%s \\ud83d"}'),
    ],
)
async def test_a_lone_surrogate_is_refused_without_echoing_it(client, pot, plant, caplog, method, path, body):
    caplog.set_level(logging.DEBUG)

    r = await client.request(method, path.format(pot=pot.id, plant=plant.id), content=(body % SECRET).encode(),
                             headers={"content-type": "application/json"})

    assert r.status_code == 422
    assert SECRET not in r.text
    assert not [record for record in caplog.records if SECRET in record.getMessage()]


async def test_a_refused_search_is_not_echoed(client):
    r = await client.get("/api/geocode", params={"q": f"{SECRET}\x01"})

    assert r.status_code == 422
    assert SECRET not in r.text
    assert r.json()["detail"][0]["msg"]
