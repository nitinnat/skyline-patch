from datetime import timedelta

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from app.main import MAX_BODY_BYTES, app
from app.models import PairedDevice
from app.pairing.access import INGRESS_HEADER, allowed_host, device_name
from tests.conftest import DEFAULT_NOW

IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1"
PNG = b"\x89PNG\r\n\x1a\n" + bytes(32)


@pytest.fixture
async def phone(client):
    """A device on the home network: it comes in through the frontend's network listener."""
    transport = ASGITransport(app=app)
    headers = {INGRESS_HEADER: "lan", "user-agent": IPHONE}
    async with AsyncClient(transport=transport, base_url="http://192.168.1.20:5181", headers=headers) as phone:
        yield phone


async def new_code(client) -> str:
    return (await client.post("/api/pairing/codes")).json()["code"]


async def pair(phone, code: str):
    return await phone.post("/api/pairing", json={"code": code})


async def test_a_device_on_the_network_sees_nothing_until_it_is_paired(client, phone, garden, pot, media_dir):
    (media_dir / f"{'a' * 32}.png").write_bytes(PNG)

    assert (await phone.get("/api/pairing")).json() == {"access": "none"}
    for path in ("/api/garden", "/api/today", "/api/farm", f"/media/{'a' * 32}.png"):
        r = await phone.get(path)
        assert r.status_code == 401 and r.json() == {"detail": "Pair this device first."}, path
    assert (await phone.delete(f"/api/pots/{pot.id}")).status_code == 401


async def test_the_laptop_needs_no_code(client, garden):
    assert (await client.get("/api/pairing")).json() == {"access": "local"}
    assert (await client.get("/api/garden")).status_code == 200


async def test_a_code_from_the_laptop_pairs_a_phone_for_good(client, phone, session, garden):
    code = await client.post("/api/pairing/codes")
    assert code.status_code == 201
    assert code.json()["expires_at"] == (DEFAULT_NOW + timedelta(minutes=5)).isoformat().replace("+00:00", "Z")

    r = await pair(phone, code.json()["code"])

    assert r.status_code == 201 and r.json() == {"access": "paired"}
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie and f"max-age={400 * 24 * 3600}" in cookie
    assert (await phone.get("/api/pairing")).json() == {"access": "paired"}
    assert (await phone.get("/api/garden")).status_code == 200
    device = await session.scalar(select(PairedDevice))
    assert (device.name, device.created_at, device.last_seen) == ("Safari on iPhone", DEFAULT_NOW, DEFAULT_NOW)
    assert device.token_hash != phone.cookies["garden_device"] and len(device.token_hash) == 64


async def test_a_code_works_once(client, phone):
    code = await new_code(client)
    assert (await pair(phone, code)).status_code == 201

    phone.cookies.clear()
    r = await pair(phone, code)

    assert r.status_code == 403 and "not right" in r.json()["detail"]


async def test_an_expired_code_is_refused(client, phone, set_now):
    code = await new_code(client)
    set_now(DEFAULT_NOW + timedelta(minutes=5))

    assert (await pair(phone, code)).status_code == 403


async def test_a_new_code_replaces_the_last_one(client, phone):
    old = await new_code(client)
    new = await new_code(client)

    assert (await pair(phone, old)).status_code == 403 or old == new
    assert (await pair(phone, new)).status_code == 201


async def test_five_wrong_guesses_burn_the_code(client, phone):
    code = await new_code(client)
    wrong = f"{(int(code) + 1) % 10**6:06d}"
    for _ in range(5):
        assert (await pair(phone, wrong)).status_code == 403

    assert (await pair(phone, code)).status_code == 403


async def test_pairing_attempts_are_limited_across_every_device(client, phone, set_now):
    for _ in range(10):
        assert (await pair(phone, "000000")).status_code == 403

    limited = await pair(phone, "000000")
    assert limited.status_code == 429 and limited.json() == {"detail": "Too many tries. Wait a minute and try again."}

    set_now(DEFAULT_NOW + timedelta(minutes=1))
    assert (await pair(phone, await new_code(client))).status_code == 201


@pytest.mark.parametrize("code", ["12345", "1234567", "abcdef", ""])
async def test_a_code_is_six_digits(phone, code):
    assert (await pair(phone, code)).status_code == 422


async def test_only_the_laptop_hands_out_codes_and_manages_devices(client, phone, session):
    assert (await pair(phone, await new_code(client))).status_code == 201

    for request in (phone.post("/api/pairing/codes"), phone.get("/api/pairing/devices"),
                    phone.delete("/api/pairing/devices/1")):
        r = await request
        assert r.status_code == 403 and r.json() == {"detail": "Pairing is managed from the laptop."}
    assert await session.scalar(select(PairedDevice.id)) == 1


async def test_the_laptop_lists_and_removes_paired_devices(client, phone, garden):
    await pair(phone, await new_code(client))

    devices = (await client.get("/api/pairing/devices")).json()
    assert devices == [{"id": 1, "name": "Safari on iPhone", "created_at": "2026-01-15T18:00:00Z",
                        "last_seen": "2026-01-15T18:00:00Z"}]

    assert (await client.delete("/api/pairing/devices/1")).status_code == 204
    assert (await client.delete("/api/pairing/devices/1")).status_code == 404
    assert (await client.get("/api/pairing/devices")).json() == []
    assert (await phone.get("/api/garden")).status_code == 401
    assert (await phone.get("/api/pairing")).json() == {"access": "none"}


async def test_last_seen_moves_at_most_once_an_hour(client, phone, session, garden, set_now):
    await pair(phone, await new_code(client))

    set_now(DEFAULT_NOW + timedelta(minutes=59))
    await phone.get("/api/garden")
    assert await session.scalar(select(PairedDevice.last_seen)) == DEFAULT_NOW

    set_now(DEFAULT_NOW + timedelta(hours=2))
    await phone.get("/api/garden")
    assert await session.scalar(select(PairedDevice.last_seen)) == DEFAULT_NOW + timedelta(hours=2)


async def test_a_paired_phone_sees_photos(client, phone, media_dir):
    (media_dir / f"{'b' * 32}.png").write_bytes(PNG)
    await pair(phone, await new_code(client))

    r = await phone.get(f"/media/{'b' * 32}.png")

    assert r.status_code == 200 and r.content == PNG and r.headers["x-content-type-options"] == "nosniff"


@pytest.mark.parametrize("name", ["missing.png", f"{'c' * 32}.svg", f"{'c' * 32}.png"])
async def test_media_serves_only_stored_photo_names(client, media_dir, name):
    assert (await client.get(f"/media/{name}")).status_code in (404, 422)


@pytest.mark.parametrize(
    ("host", "allowed"),
    [
        ("localhost:5180", True),
        ("127.0.0.1:5180", True),
        ("[::1]:5180", True),
        ("192.168.4.20:5181", True),
        ("10.0.0.7:5181", True),
        ("garden-laptop.local:5181", True),
        ("evil.example", False),
        ("localhost.evil.example", False),
        ("8.8.8.8", False),
        ("", False),
        ("[bad", False),
    ],
)
def test_the_host_allowlist(host, allowed):
    assert allowed_host(host) is allowed


async def test_an_unknown_host_is_refused_before_any_route(client, garden):
    r = await client.get("/api/garden", headers={"host": "rebound.example"})

    assert r.status_code == 400 and r.json() == {"detail": "Unknown host."}


@pytest.mark.parametrize(
    ("headers", "refused"),
    [
        ({"sec-fetch-site": "cross-site"}, True),
        ({"sec-fetch-site": "same-site"}, True),
        ({"sec-fetch-site": "same-origin"}, False),
        ({"sec-fetch-site": "none"}, False),
        ({"origin": "http://evil.example"}, True),
        ({"origin": "null"}, True),
        ({"origin": "http://localhost"}, False),
        ({}, False),
    ],
)
async def test_writes_from_other_sites_are_refused(client, session, garden, headers, refused):
    r = await client.post("/api/areas", headers=headers,
                          json={"name": "Bed", "width_ft": 4, "depth_ft": 2, "sun": "S", "rain_reaches": True})

    assert (r.status_code == 403) is refused
    assert (r.json() == {"detail": "Requests from other sites are refused."}) is refused


async def test_reads_from_other_sites_are_left_to_the_browser(client, garden):
    assert (await client.get("/api/garden", headers={"sec-fetch-site": "cross-site"})).status_code == 200


async def test_a_body_that_says_it_is_too_large_is_refused_unread(client, pot, media_dir):
    r = await client.post(f"/api/pots/{pot.id}/photo", content=b"x", headers={"content-length": str(MAX_BODY_BYTES + 1)})

    assert r.status_code == 413 and r.json() == {"detail": "The request is too large."}


async def test_a_streamed_body_is_cut_off_at_the_limit(client, pot, media_dir):
    async def chunks():
        yield b'--x\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n'
        for _ in range(12):
            yield PNG + bytes(1024 * 1024)

    r = await client.post(f"/api/pots/{pot.id}/photo", content=chunks(),
                          headers={"content-type": "multipart/form-data; boundary=x"})

    assert r.status_code == 413 and r.json() == {"detail": "The request is too large."}
    assert list(media_dir.iterdir()) == []


@pytest.mark.parametrize(
    ("user_agent", "name"),
    [
        (IPHONE, "Safari on iPhone"),
        ("Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0 Mobile Safari/537.36",
         "Chrome on Android"),
        ("Mozilla/5.0 (iPad; CPU OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/150.0 Mobile/15E148 Safari/604.1",
         "Chrome on iPad"),
        ("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0", "Firefox on Windows PC"),
        ("curl/8.0", "Unknown device"),
        ("", "Unknown device"),
    ],
)
def test_a_device_is_named_from_its_browser(user_agent, name):
    assert device_name(user_agent) == name
