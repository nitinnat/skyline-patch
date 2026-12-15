import logging
from datetime import timedelta
from functools import partial

import httpx
import pytest
from fastapi import HTTPException

from app.catalogue.lookup import notes
from app.deps import get_http
from app.farm.schemas import MAX_SPOTS
from app.gate import MAX_JSON_BYTES
from app.main import app
from app.outside import CALLS_A_MINUTE, KEEP_FOR, KEPT, WIKIPEDIA, Budget, Lookups
from tests.conftest import DEFAULT_NOW
from tests.fakes import HANDLERS, WEATHER_HOST, WIKIPEDIA_ANSWER, WIKIPEDIA_HOST, open_meteo, refuse, wikipedia
from tests.photos import PNG
from tests.test_lookup import BASIL_NOTES, ONLINE_PICK, fake_client
from tests.test_weather_now import CURRENT

SEARCHES = ["/api/geocode", "/api/plant-search"]


@pytest.fixture
def asked():
    """The hosts of every outside call the app makes, answered by the usual fakes, and with current weather and a
    timezone for anything but a forecast asked of the weather host."""
    hosts = []

    def recording(request: httpx.Request) -> httpx.Response:
        hosts.append(request.url.host)
        if request.url.host == WEATHER_HOST and "daily" not in request.url.params:
            return httpx.Response(200, json={"current": CURRENT, "timezone": "America/Chicago"})
        return open_meteo(request)

    async def get_recording_http():
        async with httpx.AsyncClient(transport=httpx.MockTransport(recording)) as http:
            yield http

    app.dependency_overrides[get_http] = get_recording_http
    return hosts


@pytest.mark.parametrize("path", SEARCHES)
@pytest.mark.parametrize("q", ["x" * 101, "basil\x00", "line\nbreak"])
async def test_a_search_too_long_or_with_control_characters_is_422(client, asked, path, q):
    assert (await client.get(path, params={"q": q})).status_code == 422
    assert asked == []


@pytest.mark.parametrize("path", SEARCHES)
async def test_a_hundred_characters_is_searched(client, asked, path):
    assert (await client.get(path, params={"q": "b" * 100})).status_code == 200
    assert len(asked) == 1


@pytest.mark.parametrize("path", SEARCHES)
async def test_the_same_search_twice_asks_outside_once(client, asked, path):
    first = await client.get(path, params={"q": "Plainview"})
    second = await client.get(path, params={"q": " plainview "})

    assert first.json() == second.json() and len(asked) == 1


async def test_a_kept_answer_is_asked_again_once_it_goes_stale(client, asked, set_now):
    await client.get("/api/geocode", params={"q": "plainview"})
    set_now(DEFAULT_NOW + KEEP_FOR)

    await client.get("/api/geocode", params={"q": "plainview"})

    assert len(asked) == 2


async def test_the_timezone_of_nearby_coordinates_is_asked_once(client, asked):
    first = await client.get("/api/timezone", params={"lat": 40.0, "lon": -100.0})
    second = await client.get("/api/timezone", params={"lat": 40.001, "lon": -99.999})

    assert first.json() == second.json() == {"timezone": "America/Chicago"} and asked == [WEATHER_HOST]


@pytest.mark.parametrize("path", SEARCHES)
async def test_the_search_past_the_budget_is_429_until_a_minute_has_passed(client, asked, set_now, path):
    for n in range(CALLS_A_MINUTE):
        set_now(DEFAULT_NOW + timedelta(seconds=n))
        assert (await client.get(path, params={"q": f"place {n}"})).status_code == 200

    refused = await client.get(path, params={"q": "one more"})
    kept = await client.get(path, params={"q": "place 0"})
    set_now(DEFAULT_NOW + timedelta(minutes=1))
    later = await client.get(path, params={"q": "one more"})

    assert refused.status_code == 429 and refused.headers["retry-after"] == "31"
    assert refused.json() == {"detail": "Too many searches just now. Try again in a minute."}
    assert kept.status_code == 200 and later.status_code == 200
    assert len(asked) == CALLS_A_MINUTE + 1


async def test_place_searches_and_timezones_share_open_meteos_budget(client, asked):
    for n in range(CALLS_A_MINUTE):
        await client.get("/api/geocode", params={"q": f"place {n}"})

    assert (await client.get("/api/timezone", params={"lat": 40.0, "lon": -100.0})).status_code == 429
    assert (await client.get("/api/plant-search", params={"q": "basil"})).status_code == 200


async def test_the_forecast_still_refreshes_after_the_searches_spent_the_budget(client, garden, asked):
    for n in range(CALLS_A_MINUTE):
        await client.get("/api/geocode", params={"q": f"place {n}"})

    assert (await client.get("/api/outlook")).status_code == 200
    assert (await client.get("/api/weather/now")).json()["condition"] == "rain"
    assert asked[CALLS_A_MINUTE:] == [WEATHER_HOST, WEATHER_HOST]


async def test_the_forecast_counts_against_the_searches():
    budget = Budget()
    for _ in range(CALLS_A_MINUTE):
        budget.draw(DEFAULT_NOW)

    with pytest.raises(HTTPException) as refused:
        budget.spend(DEFAULT_NOW)

    assert refused.value.status_code == 429


async def test_only_the_most_recently_used_answers_are_kept():
    lookups, asked = Lookups[str](Budget()), []

    async def ask(key: int) -> str:
        asked.append(key)
        return str(key)

    for key in range(KEPT + 1):
        lookups.budget.__init__()
        await lookups.answer(key, DEFAULT_NOW, partial(ask, key))
    await lookups.answer(1, DEFAULT_NOW, lambda: ask(1))
    await lookups.answer(0, DEFAULT_NOW, lambda: ask(0))

    assert asked == [*range(KEPT + 1), 0]


async def test_a_megabyte_of_json_is_refused_before_it_is_read(client, garden):
    body = b'{"name": "' + b"x" * 1024 * 1024 + b'"}'

    r = await client.patch("/api/garden", content=body, headers={"content-type": "application/json"})

    assert r.status_code == 413 and r.json() == {"detail": "The request is too large."}


async def test_a_streamed_json_body_is_cut_off_at_the_cap(client, garden):
    async def chunks():
        yield b'{"name": "'
        for _ in range(MAX_JSON_BYTES // 65536 + 1):
            yield b"x" * 65536
        yield b'"}'

    r = await client.patch("/api/garden", content=chunks(), headers={"content-type": "application/json"})

    assert r.status_code == 413


async def test_a_multipart_body_off_the_upload_routes_gets_the_json_cap(client, garden):
    r = await client.patch("/api/garden", files={"file": ("a.png", PNG + bytes(MAX_JSON_BYTES), "image/png")})

    assert r.status_code == 413


async def test_a_five_megabyte_photo_still_uploads(client, pot, media_dir):
    r = await client.post(f"/api/pots/{pot.id}/photo", files={"file": ("leaf.png", PNG + bytes(5 * 1024 * 1024), "image/png")})

    assert r.status_code == 201


async def test_the_largest_landscaping_stroke_fits_under_the_cap(client, garden):
    spots = [{"x": 199, "y": 199, "layer": "edge_n"} for _ in range(MAX_SPOTS)]

    r = await client.post("/api/farm/landscape", json={"kind": "stone_wall_long_name", "spots": spots})

    assert r.status_code == 404


async def test_a_landscaping_stroke_over_the_spot_limit_is_422(client, garden):
    spots = [{"x": 1, "y": 1, "layer": "ground"}] * (MAX_SPOTS + 1)

    r = await client.post("/api/farm/landscape", json={"kind": None, "spots": spots})

    assert r.status_code == 422


async def test_a_species_summary_is_asked_of_wikipedia_once(client, asked, pot):
    for _ in range(2):
        assert (await client.post(f"/api/pots/{pot.id}/plants", json=ONLINE_PICK)).status_code == 201

    assert asked.count(WIKIPEDIA_HOST) == 1


async def test_a_failed_summary_is_asked_again(client, asked, pot, monkeypatch):
    monkeypatch.setitem(HANDLERS, WIKIPEDIA_HOST, refuse)
    await client.post(f"/api/pots/{pot.id}/plants", json=ONLINE_PICK)
    monkeypatch.setitem(HANDLERS, WIKIPEDIA_HOST, wikipedia)
    await client.post(f"/api/pots/{pot.id}/plants", json=ONLINE_PICK)

    assert asked.count(WIKIPEDIA_HOST) == 2


WIKIPEDIA_PAGES = {
    "Ocimum_basilicum": WIKIPEDIA_ANSWER,
    "Ocimum_Basilicum": {**WIKIPEDIA_ANSWER, "type": "disambiguation"},
    "×_Hesperotropsis_leylandii": WIKIPEDIA_ANSWER,
}


def wikipedia_by_title(request: httpx.Request) -> httpx.Response:
    title = request.url.path.rsplit("/", 1)[-1]
    page = WIKIPEDIA_PAGES.get(title[:1].upper() + title[1:])
    return httpx.Response(200, json=page) if page else httpx.Response(404)


async def test_an_oddly_cased_name_does_not_spoil_the_kept_summary():
    async with fake_client(wikipedia_by_title) as client:
        await notes("ocimum Basilicum", client, DEFAULT_NOW)
        assert await notes("Ocimum basilicum", client, DEFAULT_NOW) == BASIL_NOTES


async def test_an_intergeneric_hybrids_summary_is_found():
    async with fake_client(wikipedia_by_title) as client:
        assert await notes("× Hesperotropsis leylandii", client, DEFAULT_NOW) == BASIL_NOTES


async def test_a_plant_added_past_wikipedias_budget_is_added_without_notes(client, asked, pot, caplog):
    caplog.set_level(logging.INFO, logger="app")
    for _ in range(CALLS_A_MINUTE):
        WIKIPEDIA.draw(DEFAULT_NOW)

    r = await client.post(f"/api/pots/{pot.id}/plants", json=ONLINE_PICK)

    assert r.status_code == 201 and r.json()["profile"]["notes"] is None
    assert asked == [] and "[lookup] Wikipedia budget spent" in caplog.text
