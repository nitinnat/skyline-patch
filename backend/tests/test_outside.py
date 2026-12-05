import asyncio

import httpx
import pytest

from app.catalogue.lookup.online import fetch_summary
from app.deps import get_http
from app.main import app
from app.outside import MAX_BYTES, fetch
from tests.fakes import WIKIPEDIA_ANSWER

URL = "https://api.example.org/answer"


def fake_client(handler) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


async def test_an_answer_is_read_with_the_garden_user_agent():
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, content=b'{"ok": true}')

    async with fake_client(handler) as client:
        assert await fetch(client, URL, 1, params={"q": "basil"}) == b'{"ok": true}'

    assert seen[0].url.params["q"] == "basil" and seen[0].headers["user-agent"] == "garden-game/0.1"


async def test_an_answer_over_the_byte_limit_is_refused():
    async with fake_client(lambda request: httpx.Response(200, content=bytes(MAX_BYTES + 1))) as client:
        with pytest.raises(ValueError, match="too large"):
            await fetch(client, URL, 1)


async def test_a_redirect_on_the_same_host_is_followed():
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/answer":
            return httpx.Response(302, headers={"location": "/moved"})
        return httpx.Response(200, content=b"here")

    async with fake_client(handler) as client:
        assert await fetch(client, URL, 1) == b"here"


async def test_a_redirect_to_another_host_is_refused_unsent():
    hosts = []

    def handler(request: httpx.Request) -> httpx.Response:
        hosts.append(request.url.host)
        return httpx.Response(302, headers={"location": "https://elsewhere.example/steal"})

    async with fake_client(handler) as client:
        with pytest.raises(httpx.HTTPStatusError):
            await fetch(client, URL, 1)

    assert hosts == ["api.example.org"]


async def test_endless_redirects_stop():
    async with fake_client(lambda request: httpx.Response(302, headers={"location": "/again"})) as client:
        with pytest.raises(httpx.TooManyRedirects):
            await fetch(client, URL, 1)


async def test_a_slow_trickle_is_bounded_in_total():
    class Trickle(httpx.AsyncByteStream):
        async def __aiter__(self):
            for _ in range(100):
                await asyncio.sleep(0.01)
                yield b"x"

    async with fake_client(lambda request: httpx.Response(200, stream=Trickle())) as client:
        with pytest.raises(TimeoutError):
            await fetch(client, URL, 0.1)


async def test_a_scientific_name_is_one_path_segment_on_wikipedia():
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url)
        return httpx.Response(200, json=WIKIPEDIA_ANSWER)

    async with fake_client(handler) as client:
        await fetch_summary("../../../w/api.php?action=query", client)

    assert seen[0].host == "en.wikipedia.org"
    assert seen[0].raw_path.startswith(b"/api/rest_v1/page/summary/..%2F..%2F..%2Fw%2Fapi.php%3F")


async def test_a_long_summary_is_cut_at_a_word():
    extract = "Basil is a herb " + "with many leaves " * 40 + "in summer."

    async with fake_client(lambda request: httpx.Response(200, json={**WIKIPEDIA_ANSWER, "extract": extract})) as client:
        notes = await fetch_summary("Ocimum basilicum", client)

    assert len(notes) <= 300 and notes.endswith(" with...") and "  " not in notes


async def test_a_long_summary_with_no_spaces_is_still_cut():
    extract = "x" * 1000 + "."

    async with fake_client(lambda request: httpx.Response(200, json={**WIKIPEDIA_ANSWER, "extract": extract})) as client:
        notes = await fetch_summary("Ocimum basilicum", client)

    assert notes == "x" * 297 + "..."


@pytest.mark.parametrize("bad", [{"latitude": 400.0}, {"timezone": "Mars/Olympus"}, {"name": "x" * 201}])
async def test_geocoding_answers_with_impossible_places_are_refused(client, bad):
    place = {"name": "Nowhere", "latitude": 40.0, "longitude": -100.0, "timezone": "America/Chicago", **bad}

    async def get_bad_http():
        async with fake_client(lambda request: httpx.Response(200, json={"results": [place]})) as http:
            yield http

    app.dependency_overrides[get_http] = get_bad_http
    r = await client.get("/api/geocode", params={"q": "nowhere"})

    assert r.status_code == 502 and r.json() == {"detail": "Place search is unavailable."}
