import logging
from datetime import timedelta
from http.cookies import SimpleCookie

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

import asyncio

from app.gate import MAX_UPLOAD_BYTES, REQUEST_HEADER
from app.main import app
from app.models import PairedDevice, Quest
import segno

from app import gate as gate_module
from app.pairing import access
from app.pairing import router as pairing_router
from app.pairing.access import COOKIE, DEVICE_LIFETIME, IDLE_LIFETIME, INGRESS_HEADER, allowed_host, device_name
from tests.conftest import DEFAULT_NOW, INGRESS_SECRET
from tests.photos import PNG

IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1"


@pytest.fixture
async def phone(client):
    """A device on the home network: it comes in through the frontend's network listener."""
    transport = ASGITransport(app=app)
    headers = {INGRESS_HEADER: "lan", "user-agent": IPHONE, REQUEST_HEADER: "1"}
    async with AsyncClient(transport=transport, base_url="https://192.168.1.20:5181", headers=headers) as phone:
        yield phone


async def new_code(client) -> str:
    return (await client.post("/api/pairing/codes")).json()["code"]


async def pair(phone, code: str):
    return await phone.post("/api/pairing", json={"code": code})


async def test_a_device_on_the_network_sees_nothing_until_it_is_paired(client, phone, garden, pot, media_dir):
    (media_dir / f"{'a' * 32}.png").write_bytes(PNG)

    assert (await phone.get("/api/pairing")).json() == {"access": "none", "on_laptop": False}
    for path in ("/api/garden", "/api/today", "/api/farm", f"/media/{'a' * 32}.png"):
        r = await phone.get(path)
        assert r.status_code == 401 and r.json() == {"detail": "Pair this device first."}, path
    assert (await phone.delete(f"/api/pots/{pot.id}")).status_code == 401


async def test_a_browser_opened_on_the_laptop_needs_no_code(client, garden):
    asked = (await client.get("/api/pairing")).json()
    assert asked == {"access": "local", "on_laptop": True, "read_pass": asked["read_pass"]}
    assert (await client.get("/api/garden")).status_code == 200


async def test_a_code_from_the_laptop_pairs_a_phone_for_good(client, phone, session, garden):
    code = await client.post("/api/pairing/codes")
    assert code.status_code == 201
    assert code.json()["expires_in"] == 300

    r = await pair(phone, code.json()["code"])

    assert r.status_code == 201 and r.json() == {"access": "paired"}
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie and "secure" in cookie
    assert f"max-age={400 * 24 * 3600}" in cookie
    assert (await phone.get("/api/pairing")).json() == {"access": "paired", "on_laptop": False}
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


async def test_a_new_code_replaces_the_last_one(client, phone, monkeypatch):
    numbers = iter([111111, 222222])
    monkeypatch.setattr(access.secrets, "randbelow", lambda _: next(numbers))
    old, new = await new_code(client), await new_code(client)

    assert (old, new) == ("111111", "222222")
    assert (await pair(phone, old)).status_code == 403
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

    for request in (phone.post("/api/pairing/codes"), phone.delete("/api/pairing/devices/1")):
        r = await request
        assert r.status_code == 403 and r.json() == {"detail": "Pairing is managed from the laptop."}
    assert await session.scalar(select(PairedDevice.id)) == 1


async def test_a_paired_phone_sees_the_paired_devices_and_an_unpaired_one_does_not(client, phone):
    r = await phone.get("/api/pairing/devices")
    assert r.status_code == 401 and r.json() == {"detail": "Pair this device first."}

    await pair(phone, await new_code(client))

    assert [device["name"] for device in (await phone.get("/api/pairing/devices")).json()] == ["Safari on iPhone"]


async def test_the_laptop_lists_and_removes_paired_devices(client, phone, garden):
    await pair(phone, await new_code(client))

    devices = (await client.get("/api/pairing/devices")).json()
    assert devices == [{"id": 1, "name": "Safari on iPhone", "created_at": "2026-01-15T18:00:00Z",
                        "last_seen": "2026-01-15T18:00:00Z", "expired": False}]

    assert (await client.delete("/api/pairing/devices/1")).status_code == 204
    assert (await client.delete("/api/pairing/devices/1")).status_code == 404
    assert (await client.get("/api/pairing/devices")).json() == []
    assert (await phone.get("/api/garden")).status_code == 401
    assert (await phone.get("/api/pairing")).json() == {"access": "none", "on_laptop": False}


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
        ("192.168.1.30:5181", True),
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
        ({"origin": "https://localhost"}, True),
        ({"origin": "http://localhost:1"}, True),
        ({"origin": "not a url"}, True),
        ({}, False),
    ],
)
async def test_writes_from_other_sites_are_refused(client, session, garden, headers, refused):
    r = await client.post("/api/areas", headers=headers,
                          json={"name": "Bed", "width_ft": 4, "depth_ft": 2, "sun": "S", "rain_reaches": True})

    assert (r.status_code == 403) is refused
    assert (r.json() == {"detail": "Requests from other sites are refused."}) is refused


@pytest.mark.parametrize("path", ["/api/today", "/api/garden", "/api/weather/now"])
async def test_reads_from_other_sites_are_refused_too(client, session, garden, plant, path):
    r = await client.get(path, headers={"sec-fetch-site": "cross-site"})

    assert r.status_code == 403
    assert await session.scalar(select(func.count()).select_from(Quest)) == 0


async def test_a_phone_origin_must_be_https(client, phone):
    assert (await phone.post("/api/pairing", json={"code": "123456"},
                             headers={"origin": "http://192.168.1.20:5181"})).status_code == 403
    assert (await phone.post("/api/pairing", json={"code": "123456"},
                             headers={"origin": "https://192.168.1.20:5181"})).status_code == 403
    assert (await phone.post("/api/pairing", json={"code": "123456"},
                             headers={"origin": "https://192.168.1.20:5181"})).json()["detail"].startswith("That code")


async def test_a_body_that_says_it_is_too_large_is_refused_unread(client, pot, media_dir):
    r = await client.post(f"/api/pots/{pot.id}/photo", content=b"x", headers={"content-length": str(MAX_UPLOAD_BYTES + 1)})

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



@pytest.mark.parametrize(
    "ingress",
    [None, "local", "local ", "local wrong-secret", f"local {INGRESS_SECRET} ", f"LOCAL {INGRESS_SECRET}", "lan",
     f"lan, local {INGRESS_SECRET}"],
)
async def test_only_the_loopback_listeners_exact_secret_counts_as_the_laptop(client, garden, ingress):
    transport = ASGITransport(app=app)
    headers = {REQUEST_HEADER: "1"} | ({} if ingress is None else {INGRESS_HEADER: ingress})
    async with AsyncClient(transport=transport, base_url="https://192.168.1.20:5181", headers=headers) as device:
        assert (await device.get("/api/pairing")).json() == {"access": "none", "on_laptop": False}
        assert (await device.get("/api/garden")).status_code == 401
        assert (await device.post("/api/pairing/codes")).status_code == 403


async def test_nothing_counts_as_the_laptop_before_start_up_makes_the_secret(client, garden):
    app.state.ingress_secret = None

    assert (await client.get("/api/garden", headers={INGRESS_HEADER: "local None"})).status_code == 401


async def test_a_code_in_other_scripts_digits_is_refused_while_a_code_is_live(client, phone):
    await new_code(client)

    r = await pair(phone, "\u0661\u0662\u0663\u0664\u0665\u0666")

    assert r.status_code == 422


async def test_the_laptop_sees_each_challenge_by_its_id(client, phone, monkeypatch):
    monkeypatch.setattr(access.secrets, "randbelow", lambda _: 123456)
    first = (await client.post("/api/pairing/codes")).json()
    assert (await client.get(f"/api/pairing/codes/{first['id']}")).json() == {"expires_in": 300, "code_works": True}

    for _ in range(5):
        await pair(phone, "000000")
    assert (await client.get(f"/api/pairing/codes/{first['id']}")).json() == {"expires_in": 300, "code_works": False}

    second = (await client.post("/api/pairing/codes")).json()
    assert (await client.get(f"/api/pairing/codes/{first['id']}")).json() == {"expires_in": None, "code_works": False}
    assert (await client.get(f"/api/pairing/codes/{second['id']}")).json()["expires_in"] == 300
    assert (await phone.get(f"/api/pairing/codes/{second['id']}")).status_code == 403


async def test_a_device_paired_longer_ago_than_its_lifetime_is_refused(client, phone, garden, set_now):
    await pair(phone, await new_code(client))

    set_now(DEFAULT_NOW + timedelta(days=401))

    assert (await phone.get("/api/garden")).status_code == 401


async def test_a_device_unseen_for_its_idle_lifetime_is_refused_and_listed_as_expired(client, phone, garden, set_now):
    await pair(phone, await new_code(client))

    set_now(DEFAULT_NOW + IDLE_LIFETIME - timedelta(minutes=1))
    assert (await phone.get("/api/garden")).status_code == 200

    set_now(DEFAULT_NOW + 2 * IDLE_LIFETIME - timedelta(minutes=1))
    assert (await phone.get("/api/garden")).status_code == 401
    assert (await phone.get("/api/pairing")).json() == {"access": "none", "on_laptop": False}
    assert [device["expired"] for device in (await client.get("/api/pairing/devices")).json()] == [True]

    assert (await pair(phone, await new_code(client))).status_code == 201
    assert (await phone.get("/api/garden")).status_code == 200


async def test_a_device_last_seen_exactly_its_idle_lifetime_ago_is_refused(client, phone, garden, set_now):
    await pair(phone, await new_code(client))

    set_now(DEFAULT_NOW + IDLE_LIFETIME)

    assert (await phone.get("/api/garden")).status_code == 401


def flags(header: str) -> dict:
    cookie = SimpleCookie(header)[COOKIE]
    return {name: cookie[name] for name in ("path", "domain", "httponly", "samesite", "secure")}


async def test_a_refused_device_has_its_cookie_deleted_as_it_was_set(client, phone, garden, set_now):
    paired = await pair(phone, await new_code(client))
    set_now(DEFAULT_NOW + IDLE_LIFETIME)

    for path in ("/api/garden", "/api/pairing/devices"):
        r = await phone.get(path, headers={"cookie": f"{COOKIE}={paired.cookies[COOKIE]}"})
        deleted = SimpleCookie(r.headers["set-cookie"])[COOKIE]
        assert r.status_code == 401 and (deleted.value, deleted["max-age"]) == ("", "0"), path
        assert flags(r.headers["set-cookie"]) == flags(paired.headers["set-cookie"]), path
    assert COOKIE not in phone.cookies


async def test_only_a_refused_cookie_is_deleted(client, phone, garden):
    assert "set-cookie" not in (await phone.get("/api/garden")).headers

    dead = {"cookie": f"{COOKIE}=dead"}
    assert "set-cookie" not in (await phone.get("/api/pairing", headers=dead)).headers
    r = await phone.post("/api/pairing", json={"code": await new_code(client)}, headers=dead)

    assert r.status_code == 201 and len(r.headers.get_list("set-cookie")) == 1 and r.cookies[COOKIE]
    assert (await phone.get("/api/garden")).status_code == 200


async def test_the_lifetime_limit_holds_for_a_device_seen_yesterday(client, phone, garden, set_now):
    await pair(phone, await new_code(client))
    for days in (50, 100, 150, 200, 250, 300, 350, 399):
        set_now(DEFAULT_NOW + timedelta(days=days))
        assert (await phone.get("/api/garden")).status_code == 200, days

    set_now(DEFAULT_NOW + DEVICE_LIFETIME)

    assert (await phone.get("/api/garden")).status_code == 401
    assert [device["expired"] for device in (await client.get("/api/pairing/devices")).json()] == [True]


async def test_a_device_removed_while_its_request_is_admitted_is_refused_without_an_error(
    client, phone, session, garden, set_now, monkeypatch, caplog
):
    await pair(phone, await new_code(client))
    set_now(DEFAULT_NOW + timedelta(hours=2))
    read = gate_module.paired_device

    async def removed_after_the_read(*args):
        device = await read(*args)
        async with AsyncSession(session.bind) as laptop:
            await laptop.execute(delete(PairedDevice))
            await laptop.commit()
        return device

    monkeypatch.setattr(gate_module, "paired_device", removed_after_the_read)

    r = await phone.get("/api/garden")

    assert r.status_code == 401 and r.json() == {"detail": "Pair this device first."}
    assert [record for record in caplog.records if record.levelno >= logging.WARNING] == []


async def test_private_answers_are_never_cached(client, phone, garden, media_dir):
    (media_dir / f"{'e' * 32}.png").write_bytes(PNG)
    await pair(phone, await new_code(client))

    for path in ("/api/garden", f"/media/{'e' * 32}.png"):
        assert (await phone.get(path)).headers["cache-control"] == "private, no-store", path
    assert (await phone.get("/api/garden", headers={"cookie": "garden_device=nope"})).headers["cache-control"] == "no-store"


async def test_an_unpaired_upload_is_refused_without_reading_its_body(pot, client):
    read = []

    async def receive():
        read.append(True)
        return {"type": "http.request", "body": b"x" * 1024, "more_body": True}

    sent = []

    async def send(message):
        sent.append(message)

    scope = {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "POST", "scheme": "https",
        "path": f"/api/pots/{pot.id}/photo", "raw_path": b"", "query_string": b"", "root_path": "",
        "headers": [(b"host", b"192.168.1.20:5181"), (INGRESS_HEADER.encode(), b"lan"), (REQUEST_HEADER.encode(), b"1"),
                    (b"content-type", b"multipart/form-data; boundary=x")],
        "client": ("127.0.0.1", 1), "server": ("192.168.1.20", 5181),
    }

    await app(scope, receive, send)

    assert sent[0]["status"] == 401 and read == []


async def test_a_pairing_request_is_small(phone):
    r = await phone.post("/api/pairing", content=b"{" + b" " * 2048 + b"}", headers={"content-type": "application/json"})

    assert r.status_code == 413


async def test_uploads_run_a_few_at_a_time(client, pot, media_dir):
    gate = asyncio.Event()

    async def slow_chunks():
        yield b'--x\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n'
        await gate.wait()
        yield PNG + b"\r\n--x--\r\n"

    headers = {"content-type": "multipart/form-data; boundary=x"}
    first = asyncio.create_task(client.post(f"/api/pots/{pot.id}/photo", content=slow_chunks(), headers=headers))
    second = asyncio.create_task(client.post(f"/api/pots/{pot.id}/photo", content=slow_chunks(), headers=headers))
    await asyncio.sleep(0.2)

    third = await client.post(f"/api/pots/{pot.id}/photo", files={"file": ("a.png", PNG, "image/png")})
    gate.set()

    assert third.status_code == 503
    assert [(await first).status_code, (await second).status_code] == [201, 201]


async def test_only_the_laptop_hands_out_the_certificate_authority(client, phone, tls_dir):
    for path in ("/api/pairing/ca.crt", "/api/pairing/ca.mobileconfig"):
        assert (await phone.get(path)).status_code == 403, path
    crt = await client.get("/api/pairing/ca.crt", headers={REQUEST_HEADER: ""})
    profile = await client.get("/api/pairing/ca.mobileconfig", headers={REQUEST_HEADER: ""})

    assert crt.status_code == 200 and crt.headers["content-type"] == "application/x-x509-ca-cert"
    assert profile.headers["content-type"] == "application/x-apple-aspen-config"
    assert b"com.apple.security.root" in profile.content and b"Garden Game local CA" in profile.content


async def test_the_laptop_gets_the_phone_address_as_a_qr_code(client, phone, tls_dir):
    setup = (await client.get("/api/pairing/phone")).json()

    assert setup["url"] == "https://garden-laptop.local:5181" and len(setup["fingerprint"].split(":")) == 32
    qr = await client.get("/api/pairing/phone.svg")
    assert qr.status_code == 200 and qr.headers["content-type"] == "image/svg+xml" and b"<svg" in qr.content
    assert (await phone.get("/api/pairing/phone.svg")).status_code == 403



async def test_the_qr_code_pairs_with_a_token_too_long_to_guess(client, phone, tls_dir, session, garden):
    await new_code(client)
    token = access.codes.token

    r = await phone.post("/api/pairing", json={"token": token})

    assert r.status_code == 201 and (await phone.get("/api/garden")).status_code == 200
    assert (await phone.post("/api/pairing", json={"token": token})).status_code == 403


async def test_noise_against_the_typed_code_cannot_stop_the_owner_pairing_by_qr(client, phone, tls_dir, garden):
    await new_code(client)
    transport = ASGITransport(app=app)
    headers = {INGRESS_HEADER: "lan", REQUEST_HEADER: "1"}
    async with AsyncClient(transport=transport, base_url="https://192.168.1.66:5181", headers=headers) as noisy:
        for _ in range(15):
            await noisy.post("/api/pairing", json={"code": "000000"})
        assert (await noisy.post("/api/pairing", json={"code": "000000"})).status_code == 429

        assert (await phone.post("/api/pairing", json={"token": access.codes.token})).status_code == 201
    assert (await phone.get("/api/garden")).status_code == 200


async def test_a_new_challenge_starts_a_fresh_attempt_window(client, phone):
    await new_code(client)
    for _ in range(10):
        await pair(phone, "000000")
    assert (await pair(phone, "000000")).status_code == 429

    code = await new_code(client)

    assert (await pair(phone, code)).status_code == 201


async def test_the_qr_code_carries_the_token_only_while_a_challenge_is_open(client, tls_dir, monkeypatch):
    seen, make = [], segno.make
    monkeypatch.setattr(pairing_router.segno, "make", lambda url, **_: seen.append(url) or make(url))

    await client.get("/api/pairing/phone.svg", headers={REQUEST_HEADER: ""})
    await new_code(client)
    await client.get("/api/pairing/phone.svg", headers={REQUEST_HEADER: ""})

    assert seen == ["https://garden-laptop.local:5181", f"https://garden-laptop.local:5181/#pair={access.codes.token}"]


@pytest.mark.parametrize("body", [{"code": "123456", "token": "a" * 43}, {}, {"token": "short"}])
async def test_a_pairing_request_carries_exactly_one_secret(phone, body):
    assert (await phone.post("/api/pairing", json=body)).status_code == 422


async def test_api_requests_without_the_games_header_are_refused(client, session, garden, plant):
    for method, path in (("GET", "/api/today"), ("GET", "/api/garden"), ("POST", "/api/pairing/codes")):
        r = await client.request(method, path, headers={REQUEST_HEADER: ""})
        assert r.status_code == 403 and r.json() == {"detail": "Requests must come from the game."}, path
    assert await session.scalar(select(func.count()).select_from(Quest)) == 0


async def test_a_mismatched_origin_is_refused_even_with_same_origin_fetch_metadata(client, garden):
    r = await client.post("/api/areas", headers={"sec-fetch-site": "same-origin", "origin": "http://evil.example"},
                          json={"name": "Bed", "width_ft": 4, "depth_ft": 2, "sun": "S", "rain_reaches": True})

    assert r.status_code == 403


@pytest.mark.parametrize(
    "content_type",
    ["multipart/form-data; boundary=x", "Multipart/Form-Data; boundary=x", " multipart/form-data;boundary=x"],
)
async def test_every_spelling_of_an_upload_takes_an_upload_slot(client, pot, media_dir, content_type):
    gate = asyncio.Event()

    async def slow():
        yield b"--x\r\n"
        await gate.wait()
        yield b"--x--\r\n"

    holders = [asyncio.create_task(client.post(f"/api/pots/{pot.id}/photo", content=slow(),
                                               headers={"content-type": content_type})) for _ in range(2)]
    await asyncio.sleep(0.2)

    third = await client.post(f"/api/pots/{pot.id}/photo", files={"file": ("a.png", PNG, "image/png")})
    gate.set()
    await asyncio.gather(*holders)

    assert third.status_code == 503


async def test_a_pairing_request_never_takes_an_upload_slot(client, phone, pot, media_dir):
    gate = asyncio.Event()

    async def slow():
        yield b"--x\r\n"
        await gate.wait()
        yield b"--x--\r\n"

    headers = {"content-type": "multipart/form-data; boundary=x"}
    holders = [asyncio.create_task(phone.post("/api/pairing", content=slow(), headers=headers)) for _ in range(2)]
    await asyncio.sleep(0.2)

    upload = await client.post(f"/api/pots/{pot.id}/photo", files={"file": ("a.png", PNG, "image/png")})
    gate.set()
    await asyncio.gather(*holders)

    assert upload.status_code == 201


async def test_a_multipart_pairing_body_must_arrive_as_quickly_as_any_other(phone, monkeypatch):
    monkeypatch.setattr(gate_module, "BODY_SECONDS", 0.2)

    async def slow():
        yield b"--x\r\n"
        await asyncio.sleep(2)
        yield b"--x--\r\n"

    r = await phone.post("/api/pairing", content=slow(), headers={"content-type": "multipart/form-data; boundary=x"})

    assert r.status_code == 408


async def test_an_upload_that_stalls_times_out_and_frees_its_slot(client, pot, media_dir, monkeypatch):
    monkeypatch.setattr(gate_module, "UPLOAD_SECONDS", 0.3)

    async def stalled():
        yield b'--x\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n'
        await asyncio.sleep(5)
        yield b""

    headers = {"content-type": "multipart/form-data; boundary=x"}
    stuck = await asyncio.gather(*(client.post(f"/api/pots/{pot.id}/photo", content=stalled(), headers=headers)
                                   for _ in range(2)))

    assert [r.status_code for r in stuck] == [408, 408]
    assert (await client.post(f"/api/pots/{pot.id}/photo", files={"file": ("a.png", PNG, "image/png")})).status_code == 201
    assert len(list(media_dir.iterdir())) == 1


async def test_a_pairing_body_must_arrive_quickly(phone, monkeypatch):
    monkeypatch.setattr(gate_module, "BODY_SECONDS", 0.2)

    async def slow():
        yield b'{"code": '
        await asyncio.sleep(2)
        yield b'"123456"}'

    r = await phone.post("/api/pairing", content=slow(), headers={"content-type": "application/json"})

    assert r.status_code == 408
