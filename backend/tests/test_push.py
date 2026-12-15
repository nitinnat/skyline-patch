"""Notifications on frost and gale nights. The push service here is a fake inside the test process: nothing is ever
sent to a real one."""

import asyncio
import base64
import hashlib
import json
import logging
import stat
import struct
from datetime import timedelta

import httpx
import pytest
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import Pot, Quest, QuestKind, QuestStatus
from app.pairing.access import IDLE_LIFETIME
from app.push import send as send_module
from app.push.models import PushSubscription, ShelterNotice
from app.push.send import ATTEMPTS, derive, encrypt, push_host
from app.push.shelter import notify_shelter
from app.push.vapid import KEY_FILE, authorization, b64url, point, public_key, unb64url, vapid_key
from tests.conftest import DEFAULT_NOW
from tests.fakes import HANDLERS, WEATHER_HOST
from tests.test_pairing import new_code, pair, phone  # noqa: F401

ENDPOINT = "https://fcm.googleapis.com/fcm/send/stand-in-registration"
APPLE = "https://web.push.apple.com/stand-in-registration"
PATH = "/api/push/subscription"


class Browser:
    """A browser's side of a subscription: it holds the private key and reads what was sent to it."""

    def __init__(self, endpoint: str = ENDPOINT) -> None:
        self.private = ec.generate_private_key(ec.SECP256R1())
        self.auth = b"stand-in secret."
        self.endpoint = endpoint

    @property
    def subscription(self) -> dict:
        keys = {"p256dh": b64url(point(self.private.public_key())), "auth": b64url(self.auth)}
        return {"endpoint": self.endpoint, "expirationTime": None, "keys": keys}

    def read(self, body: bytes) -> dict:
        salt, (size, length) = body[:16], struct.unpack(">IB", body[16:21])
        sender, sealed = body[21:21 + length], body[21 + length:]
        assert size == 4096 and len(body) <= size
        secret = self.private.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), sender))
        shared = derive(32, self.auth, b"WebPush: info\x00" + point(self.private.public_key()) + sender, secret)
        key = derive(16, salt, b"Content-Encoding: aes128gcm\x00", shared)
        nonce = derive(12, salt, b"Content-Encoding: nonce\x00", shared)
        plain = AESGCM(key).decrypt(nonce, sealed, None)
        assert plain.endswith(b"\x02")
        return json.loads(plain[:-1])


class Service:
    """Stands in for the forecast and for every push service. `answers` are the statuses of the next pushes."""

    def __init__(self) -> None:
        self.pushes: list[httpx.Request] = []
        self.forecasts = 0
        self.answers: list[int | Exception] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if request.url.host == WEATHER_HOST:
            self.forecasts += 1
            return HANDLERS[WEATHER_HOST](request)
        assert push_host(str(request.url)) is not None
        self.pushes.append(request)
        answer = self.answers.pop(0) if self.answers else 201
        if isinstance(answer, Exception):
            raise answer
        return httpx.Response(answer)


@pytest.fixture
def service(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "ca_dir", tmp_path / "ca")
    monkeypatch.setattr(send_module, "WAITS", (0, 0))
    return Service()


@pytest.fixture
def watch(service, session, set_now):
    """One look by the background watch, in a session of its own as in the running server."""

    async def watch(now=DEFAULT_NOW) -> None:
        set_now(now)
        async with httpx.AsyncClient(transport=httpx.MockTransport(service)) as http:
            async with AsyncSession(session.bind, expire_on_commit=False) as own:
                await notify_shelter(own, now, http)

    return watch


@pytest.fixture
async def browser(client, service) -> Browser:
    browser = Browser()
    assert (await client.put(PATH, json=browser.subscription)).status_code == 204
    return browser


async def count(session, model) -> int:
    return await session.scalar(select(func.count()).select_from(model))


def test_the_message_is_encrypted_as_the_web_push_standard_s_worked_example():
    """RFC 8291, section 5 and appendix A."""
    sender = ec.derive_private_key(int.from_bytes(unb64url("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw")), ec.SECP256R1())
    sealed = encrypt(
        b"When I grow up, I want to be a watermelon",
        "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
        "BTBZMqHH6r4Tts7J_aSIgg",
        sender,
        unb64url("DGv6ra1nlYgDCS1FRnbzlw"),
    )
    header = "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8"
    ciphertext = "8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ"
    assert sealed == unb64url(header) + unb64url(ciphertext)


def test_each_message_has_its_own_key_and_salt():
    browser = Browser()
    keys = browser.subscription["keys"]
    first, second = (encrypt(b"{}", keys["p256dh"], keys["auth"]) for _ in range(2))
    assert first != second and browser.read(first) == browser.read(second) == {}


def test_the_signing_key_is_made_once_and_only_its_owner_can_read_it(tmp_path, caplog):
    caplog.set_level(logging.INFO)
    key = vapid_key(tmp_path)
    file = tmp_path / KEY_FILE
    assert stat.S_IMODE(file.stat().st_mode) == 0o600
    made = file.read_bytes()
    vapid_key.cache_clear()
    assert public_key(vapid_key(tmp_path)) == public_key(key) and file.read_bytes() == made
    assert len(unb64url(public_key(key))) == 65
    assert all(line not in caplog.text for line in made.decode().splitlines())


def test_a_push_is_signed_for_its_own_service_only(tmp_path):
    key = vapid_key(tmp_path)
    scheme, token, shown = authorization(key, "web.push.apple.com", DEFAULT_NOW, "mailto:garden@example.com").split(" ")
    assert scheme == "vapid" and shown == f"k={public_key(key)}"
    header, claims, signature = token.removeprefix("t=").removesuffix(",").split(".")
    assert json.loads(unb64url(header)) == {"typ": "JWT", "alg": "ES256"}
    assert json.loads(unb64url(claims)) == {
        "aud": "https://web.push.apple.com",
        "exp": int((DEFAULT_NOW + timedelta(hours=12)).timestamp()),
        "sub": "mailto:garden@example.com",
    }
    raw = unb64url(signature)
    key.public_key().verify(
        encode_dss_signature(int.from_bytes(raw[:32]), int.from_bytes(raw[32:])), f"{header}.{claims}".encode(),
        ec.ECDSA(hashes.SHA256()),
    )


@pytest.mark.parametrize(
    "endpoint, host",
    [
        (ENDPOINT, "fcm.googleapis.com"),
        (APPLE, "web.push.apple.com"),
        ("https://updates.push.services.mozilla.com/wpush/v2/stand-in", "updates.push.services.mozilla.com"),
        ("https://wns2-by3p.notify.windows.com/w/?token=stand-in", "wns2-by3p.notify.windows.com"),
        ("http://fcm.googleapis.com/fcm/send/x", None),
        ("https://fcm.googleapis.com:8443/fcm/send/x", None),
        ("https://fcm.googleapis.com.example.net/fcm/send/x", None),
        ("https://examplepush.apple.com/x", None),
        ("https://push.apple.com/x", None),
        ("https://user@fcm.googleapis.com/x", None),
        ("https://example.net\\.push.apple.com/x", None),
        ("https://example.net#.push.apple.com/x", None),
        ("https://FCM.googleapis.com/x", None),
        ("https://fcm.googleapis.com./x", None),
        ("https://192.168.1.1/x", None),
        ("https://localhost/x", None),
        ("https://backend/x", None),
        ("https://fcm.googleapis.com/x y", None),
        ("https://fcm.googleapis.com", None),
        ("", None),
    ],
)
def test_only_known_push_services_are_ever_posted_to(endpoint, host):
    assert push_host(endpoint) == host


async def test_a_device_that_is_not_paired_cannot_ask_about_notifications(client, phone, service, session):
    for method, body in (("GET", None), ("PUT", Browser().subscription), ("DELETE", {"endpoint": ENDPOINT})):
        r = await phone.request(method, PATH if body else "/api/push", json=body)
        assert r.status_code == 401, method
    assert await count(session, PushSubscription) == 0
    assert not (settings.ca_dir / KEY_FILE).exists()


async def test_the_switch_stores_this_browser_and_turns_off_again(client, service, session):
    browser = Browser()
    before = (await client.get("/api/push")).json()
    assert before["subscribed"] == [] and len(unb64url(before["public_key"])) == 65

    assert (await client.put(PATH, json=browser.subscription)).status_code == 204
    assert (await client.put(PATH, json=browser.subscription)).status_code == 204

    after = (await client.get("/api/push")).json()
    assert after == {"public_key": before["public_key"], "subscribed": [hashlib.sha256(ENDPOINT.encode()).hexdigest()]}
    assert await count(session, PushSubscription) == 1

    assert (await client.request("DELETE", PATH, json={"endpoint": ENDPOINT})).status_code == 204
    assert (await client.request("DELETE", PATH, json={"endpoint": ENDPOINT})).status_code == 204
    assert await count(session, PushSubscription) == 0


def swapped(field: str, value) -> dict:
    subscription = Browser().subscription
    if field == "endpoint":
        return {**subscription, "endpoint": value}
    return {**subscription, "keys": {**subscription["keys"], field: value}}


@pytest.mark.parametrize(
    "body",
    [
        swapped("endpoint", "https://example.net/collect"),
        swapped("endpoint", "http://backend:8000/api/health"),
        swapped("endpoint", ENDPOINT + "x" * 2048),
        swapped("endpoint", 7),
        swapped("p256dh", "A" * 87),
        swapped("p256dh", "short"),
        swapped("auth", "short"),
        swapped("auth", "+" * 22),
        {"endpoint": ENDPOINT},
        [],
    ],
)
async def test_a_subscription_that_is_not_one_is_refused(client, service, session, body):
    r = await client.put(PATH, json=body)
    assert r.status_code == 422
    assert "example.net" not in r.text and "backend" not in r.text
    assert await count(session, PushSubscription) == 0


async def test_a_paired_browser_keeps_one_subscription_and_the_laptop_a_few(client, phone, service, session):
    assert (await pair(phone, await new_code(client))).status_code == 201
    for n in range(3):
        assert (await phone.put(PATH, json=Browser(f"{APPLE}-{n}").subscription)).status_code == 204
    for n in range(6):
        assert (await client.put(PATH, json=Browser(f"{ENDPOINT}-{n}").subscription)).status_code == 204

    kept = (await session.execute(select(PushSubscription.device_id, PushSubscription.endpoint))).all()
    assert sorted(endpoint for device, endpoint in kept if device is not None) == [f"{APPLE}-2"]
    assert sorted(endpoint for device, endpoint in kept if device is None) == [f"{ENDPOINT}-{n}" for n in range(2, 6)]


async def test_one_device_cannot_read_or_remove_another_s_subscription(client, phone, browser, session):
    assert (await pair(phone, await new_code(client))).status_code == 201
    assert (await phone.get("/api/push")).json()["subscribed"] == []
    assert (await phone.request("DELETE", PATH, json={"endpoint": ENDPOINT})).status_code == 204
    assert await count(session, PushSubscription) == 1


async def test_removing_a_device_removes_its_subscription(client, phone, service, session, tender_pots, watch):
    assert (await pair(phone, await new_code(client))).status_code == 201
    assert (await phone.put(PATH, json=Browser(APPLE).subscription)).status_code == 204
    [device] = (await client.get("/api/pairing/devices")).json()

    assert (await client.delete(f"/api/pairing/devices/{device['id']}")).status_code == 204

    assert await count(session, PushSubscription) == 0
    assert (await phone.put(PATH, json=Browser(APPLE).subscription)).status_code == 401
    await watch()
    assert service.pushes == [] and await count(session, PushSubscription) == 0


async def test_a_lapsed_device_s_subscription_goes_before_anything_is_sent(
    client, phone, service, session, tender_pots, watch
):
    assert (await pair(phone, await new_code(client))).status_code == 201
    assert (await phone.put(PATH, json=Browser(APPLE).subscription)).status_code == 204

    await watch(DEFAULT_NOW + IDLE_LIFETIME)

    assert service.pushes == [] and await count(session, PushSubscription) == 0


async def test_frost_tells_once_and_counts_only_the_pots_left_out(
    client, session, garden, browser, tender_pots, service, watch, caplog, set_weather
):
    # As the server logs: its own lines at INFO, and httpx, which logs each address it asks, only at WARNING.
    caplog.set_level(logging.INFO, logger="app")
    sheltered = await session.get(Pot, tender_pots[2])
    sheltered.sheltered = True
    await session.commit()

    await watch()

    [push] = service.pushes
    assert str(push.url) == ENDPOINT
    assert push.headers["content-encoding"] == "aes128gcm" and push.headers["ttl"] == "21600"
    assert push.headers["topic"] == "shelter-cold" and push.headers["authorization"].startswith("vapid t=")
    assert browser.read(push.content) == {
        "title": "Frost tomorrow night", "body": "2 pots may want shelter.", "tag": "shelter-cold",
    }
    for private in (b"basil", b"Test Garden", b"Balcony", b"40.0", b"-100.0", b"Chicago", b"shelter"):
        assert private not in push.content
    assert "stand-in-registration" not in caplog.text

    await watch()
    await watch(DEFAULT_NOW + timedelta(hours=5))
    # The next day the same night is "tonight": it has been told.
    set_weather(temp_min_f={0: 28.0})
    await watch(DEFAULT_NOW + timedelta(days=1))
    assert len(service.pushes) == 1


async def test_the_pots_counted_are_the_ones_shelter_asks_about(client, session, garden, browser, tender_pots, watch, service):
    (await session.get(Pot, tender_pots[0])).sheltered = True
    await session.commit()

    await watch()
    assert (await client.get("/api/today")).status_code == 200

    asked = await session.scalars(
        select(Quest.pot_id).where(Quest.kind == QuestKind.protect, Quest.status == QuestStatus.open)
    )
    assert sorted(asked) == tender_pots[1:]
    assert browser.read(service.pushes[0].content)["body"] == "2 pots may want shelter."


async def test_nothing_is_sent_on_an_ordinary_day(client, session, garden, browser, pot, plant, service, watch):
    await watch()

    assert service.pushes == [] and service.forecasts == 1
    assert await count(session, ShelterNotice) == 0


async def test_nothing_is_sent_for_pots_already_sheltered(client, session, garden, browser, tender_pots, service, watch):
    for pot_id in tender_pots:
        (await session.get(Pot, pot_id)).sheltered = True
    await session.commit()

    await watch()

    assert service.pushes == [] and await count(session, ShelterNotice) == 0


async def test_with_nobody_subscribed_the_forecast_is_not_even_fetched(client, session, garden, tender_pots, service, watch):
    await watch()

    assert service.forecasts == 0 and service.pushes == [] and await count(session, ShelterNotice) == 0


async def test_a_need_found_at_night_waits_for_morning(client, session, garden, browser, tender_pots, service, watch):
    # 11 pm and 7:59 am in the garden, then 8 am.
    await watch(DEFAULT_NOW + timedelta(hours=11))
    await watch(DEFAULT_NOW + timedelta(hours=19, minutes=59))
    assert service.pushes == [] and await count(session, ShelterNotice) == 0

    await watch(DEFAULT_NOW + timedelta(hours=20))
    assert browser.read(service.pushes[0].content)["title"] == "Frost tomorrow night"
    assert len(service.pushes) == 1


async def test_cold_and_wind_are_told_apart_and_one_each(
    client, session, garden, browser, pot, plant, set_weather, service, watch
):
    set_weather(temp_min_f={0: 38.0, 1: 36.0}, wind_gust_mph={0: 41.0})

    await watch()
    await watch()

    assert [browser.read(push.content) for push in service.pushes] == [
        {"title": "Cold tonight", "body": "1 pot may want shelter.", "tag": "shelter-cold"},
        {"title": "Strong gusts today", "body": "1 pot may want shelter.", "tag": "shelter-wind"},
    ]
    assert await count(session, ShelterNotice) == 3


async def test_heat_is_not_a_night_to_tell_about(client, session, garden, browser, pot, plant, set_weather, service, watch):
    set_weather(temp_max_f={0: 101.0})

    await watch()

    assert service.pushes == []


async def test_two_watches_at_once_send_one_notice(client, session, garden, browser, tender_pots, service, watch):
    await asyncio.gather(watch(), watch(), watch())

    assert len(service.pushes) == 1


async def test_a_browser_that_unsubscribed_is_forgotten(client, session, garden, browser, tender_pots, service, watch):
    service.answers = [410]

    await watch()

    assert len(service.pushes) == 1 and await count(session, PushSubscription) == 0


@pytest.mark.parametrize("answers, tries", [([500, 503, 429], ATTEMPTS), ([httpx.ConnectError("down")] * 3, ATTEMPTS),
                                            ([403], 1), ([500, 201], 2)])
async def test_a_failed_send_is_retried_a_few_times_and_never_told_twice(
    client, session, garden, browser, tender_pots, service, watch, caplog, answers, tries
):
    service.answers = list(answers)

    caplog.set_level(logging.INFO, logger="app")

    await watch()
    await watch(DEFAULT_NOW + timedelta(hours=1))

    assert len(service.pushes) == tries
    assert await count(session, PushSubscription) == 1
    assert ("not delivered" in caplog.text) == (answers[-1] != 201)
    assert "stand-in-registration" not in caplog.text


async def test_a_push_service_is_never_followed_to_another_address(client, session, garden, browser, tender_pots, watch, service):
    def redirect(request: httpx.Request) -> httpx.Response:
        if request.url.host == WEATHER_HOST:
            return HANDLERS[WEATHER_HOST](request)
        service.pushes.append(request)
        return httpx.Response(307, headers={"location": "http://backend:8000/api/health"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(redirect)) as http:
        async with AsyncSession(session.bind, expire_on_commit=False) as own:
            await notify_shelter(own, DEFAULT_NOW, http)

    assert [request.url.host for request in service.pushes] == ["fcm.googleapis.com"]


def test_the_payload_stays_far_below_what_every_push_service_takes():
    keys = Browser().subscription["keys"]
    body = json.dumps({"title": "Frost tomorrow night", "body": "999 pots may want shelter.", "tag": "shelter-cold"})
    assert len(encrypt(body.encode(), keys["p256dh"], keys["auth"])) < 2000
    assert len(base64.urlsafe_b64decode(keys["auth"] + "==")) == 16
