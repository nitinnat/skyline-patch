"""Reaching the laptop's listener is not being the laptop: other containers on the machine can reach it too. Laptop
rights also take what a browser gets for a one-time link, which only bin/open-game makes: a cookie, and a key the
page keeps for its own origin. The cookie reaches every port of the host, so alone it is worth nothing."""

import asyncio
import os
import re
import subprocess
import sys
from datetime import UTC, datetime, timedelta
from http.cookies import SimpleCookie
from pathlib import Path

import pytest
from fastapi.routing import APIRoute
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app import gate
from app.config import settings
from app.gate import OPEN, REQUEST_HEADER
from app.main import app
from app.models import LaptopBrowser, LaptopLink, PairedDevice
from app.pairing.access import (
    COOKIE, DEVICE_LIFETIME, IDLE_LIFETIME, INGRESS_HEADER, KEY_HEADER, LINK_LIFETIME, READ_PASS_LIFETIME,
    laptop_cookie, new_link, require_laptop_listener, require_local, require_paired, token_hash,
)
from tests.conftest import DEFAULT_NOW, LAPTOP, LAPTOP_KEY, LAPTOP_TOKEN
from tests import test_pairing
from tests.test_pairing import new_code, pair

phone = test_pairing.phone  # the fixture, bound by assignment so its use as an argument is no redefinition
BACKEND = Path(__file__).resolve().parents[1]
MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15"
GAME = "localhost:5180"
LAPTOP_COOKIE = laptop_cookie(GAME)


def api_routes(routes, prefix=""):
    """Every route of the app with its full path: an included router keeps its own routes behind its prefix."""
    for route in routes:
        if isinstance(route, APIRoute):
            yield from ((method, re.sub(r"{[^}]+}", "1", prefix + route.path), route) for method in sorted(route.methods))
        elif hasattr(route, "original_router"):
            yield from api_routes(route.original_router.routes, prefix + route.include_context.prefix)


ROUTES = list(api_routes(app.routes))
LAPTOP_ONLY = [(method, path) for method, path, route in ROUTES
               if any(depends.dependency is require_local for depends in route.dependencies)]
PRIVATE = [(method, path) for method, path, _ in ROUTES if not path.startswith(OPEN)]
# The only routes under an open prefix that answer a device nobody knows. Every other one must carry a guard.
ANYONE = {("GET", "/api/pairing"), ("POST", "/api/pairing"), ("POST", "/api/pairing/laptop"), ("GET", "/api/health")}
GUARDS = (require_local, require_paired, require_laptop_listener)
REFUSED_LINK = {"detail": "That link has been used or has expired. Run bin/open-game again."}


def on_the_laptop_listener(**headers: str) -> AsyncClient:
    return AsyncClient(transport=ASGITransport(app=app), base_url=f"http://{GAME}",
                       headers={INGRESS_HEADER: LAPTOP, REQUEST_HEADER: "1", "user-agent": MAC, **headers})


@pytest.fixture
async def browser(client):
    """A browser on the laptop that has not been opened with bin/open-game. Another container that reaches the
    published port looks the same to the game."""
    async with on_the_laptop_listener() as browser:
        yield browser


async def exchange(browser, token: str):
    return await browser.post("/api/pairing/laptop", json={"token": token})


async def open_game(browser, session, now=DEFAULT_NOW):
    """What the game's page does with a link from bin/open-game: the browser keeps the cookie, and the page keeps
    the key and sends it with every request from then on."""
    opened = await exchange(browser, await new_link(session, now))
    assert opened.status_code == 201
    browser.headers[KEY_HEADER] = opened.json()["key"]
    return opened


@pytest.fixture
async def opened(browser, session, garden):
    return await open_game(browser, session)


@pytest.fixture
async def thief(opened):
    """Whatever serves another port of localhost that the owner's browser has visited: the browser sent it the
    laptop's cookie, and it replays the cookie from the laptop's listener with every other header as it likes. It
    never saw the key, which the game's page keeps in storage only the game's own origin reads."""
    async with on_the_laptop_listener() as thief:
        thief.cookies.set(LAPTOP_COOKIE, opened.cookies[LAPTOP_COOKIE])
        yield thief


async def count(session, model) -> int:
    return await session.scalar(select(func.count()).select_from(model))


def test_the_laptop_only_routes_are_all_found():
    assert {
        ("POST", "/api/pairing/codes"), ("GET", "/api/pairing/codes/1"), ("GET", "/api/pairing/phone"),
        ("GET", "/api/pairing/phone.svg"), ("GET", "/api/pairing/ca.crt"), ("GET", "/api/pairing/ca.mobileconfig"),
        ("DELETE", "/api/pairing/devices/1"), ("GET", "/api/pairing/browsers"), ("DELETE", "/api/pairing/browsers/1"),
    } <= set(LAPTOP_ONLY)
    assert len(PRIVATE) > 60 and {("GET", "/api/garden"), ("GET", "/media/1")} <= set(PRIVATE)
    assert not [path for _, path in PRIVATE if path.startswith(("/api/pairing", "/api/health"))]


def test_every_route_under_an_open_prefix_is_guarded_or_listed():
    """The gate lets anyone through to an open prefix, so a new route there is open unless it carries a guard."""
    unguarded = {(method, path) for method, path, route in ROUTES if path.startswith(OPEN)
                 and not any(depends.dependency in GUARDS for depends in route.dependencies)}

    assert unguarded == ANYONE - {("POST", "/api/pairing/laptop")}
    assert not {(method, path) for method, path in LAPTOP_ONLY if not path.startswith("/api/pairing")}


@pytest.mark.parametrize(("method", "path"), LAPTOP_ONLY)
async def test_the_laptop_listener_alone_opens_no_laptop_only_route(browser, client, tls_dir, method, path):
    r = await browser.request(method, path)

    assert r.status_code == 403 and r.json() == {"detail": "Pairing is managed from the laptop."}
    assert (await client.request(method, path)).status_code in (200, 201, 204, 404)


@pytest.mark.parametrize(("method", "path"), PRIVATE)
async def test_the_laptop_listener_alone_opens_no_private_route(browser, method, path):
    r = await browser.request(method, path)

    assert r.status_code == 401 and r.json() == {"detail": "Pair this device first."}


async def test_the_laptop_listener_alone_shows_no_photo_and_is_told_where_it_is(browser, phone, media_dir):
    (media_dir / f"{'a' * 32}.png").write_bytes(b"x")

    assert (await browser.get(f"/media/{'a' * 32}.png")).status_code == 401
    assert (await browser.get("/api/pairing")).json() == {"access": "none", "on_laptop": True}
    assert (await phone.get("/api/pairing")).json() == {"access": "none", "on_laptop": False}


def replays(thief: AsyncClient) -> dict[str, dict]:
    """What the thief can send with the cookie in place of the key it never saw."""
    renamed = f"{laptop_cookie('localhost:9999')}={thief.cookies[LAPTOP_COOKIE]}"
    return {
        "no key": {},
        "a wrong key": {KEY_HEADER: "a" * 43},
        "another browser's key": {KEY_HEADER: LAPTOP_KEY},
        "the cookie's own value as the key": {KEY_HEADER: thief.cookies[LAPTOP_COOKIE]},
        "another port's host and cookie name": {"host": "localhost:9999", "cookie": renamed},
    }


@pytest.mark.parametrize(("method", "path"), [(method, path) for method, path, _ in ROUTES])
async def test_a_copied_cookie_without_its_key_is_answered_like_no_cookie(browser, thief, tls_dir, method, path):
    """Every route of the app, found by walking it, so a new one is covered the day it is added."""
    async with on_the_laptop_listener() as stranger:
        nobody = await stranger.request(method, path)

    for sent, headers in replays(thief).items():
        r = await thief.request(method, path, headers=headers)

        assert (r.status_code, r.json()) == (nobody.status_code, nobody.json()) and "set-cookie" not in r.headers, sent
        if (method, path) in PRIVATE:
            assert r.status_code == 401, sent
        elif (method, path) in LAPTOP_ONLY:
            assert r.status_code == 403, sent
        else:
            assert (method, path) in ANYONE or r.status_code == 401, sent
    assert (await browser.get("/api/pairing")).json()["access"] == "local"


async def test_a_copied_cookie_is_told_nothing_and_shown_no_photo(thief, media_dir):
    (media_dir / f"{'a' * 32}.png").write_bytes(b"x")

    assert (await thief.get("/api/pairing")).json() == {"access": "none", "on_laptop": True}
    for path in (f"/media/{'a' * 32}.png", f"/media/{'a' * 32}.png?pass=", "/api/pairing/phone.svg?pass=1.a"):
        assert (await thief.get(path)).status_code in (401, 403), path


async def test_a_pass_from_the_page_opens_what_cannot_send_the_key(browser, opened, thief, tls_dir, media_dir, set_now):
    """The thief stands in for the browser's own <img>: the cookie, no key, and here the pass from the page."""
    photo = f"/media/{'a' * 32}.png"
    (media_dir / f"{'a' * 32}.png").write_bytes(b"x")
    asked = (await browser.get("/api/pairing")).json()
    given = asked["read_pass"]
    assert asked == {"access": "local", "on_laptop": True, "read_pass": given}
    expires, signature = given.split(".")
    assert int(expires) == (DEFAULT_NOW + READ_PASS_LIFETIME).timestamp() and re.fullmatch("[0-9a-f]{64}", signature)

    for path in (photo, "/api/pairing/phone.svg", "/api/pairing/ca.crt", "/api/pairing/ca.mobileconfig"):
        assert (await thief.get(f"{path}?pass={given}")).status_code == 200, path
        assert (await thief.get(f"{path}?challenge=1&pass={given}")).status_code == 200, path
        assert (await thief.get(path)).status_code in (401, 403), path
        assert (await thief.post(f"{path}?pass={given}")).status_code in (401, 405), path

    for method, path in (("GET", "/api/garden"), ("GET", "/api/pairing/browsers"), ("POST", "/api/pairing/codes"),
                         ("DELETE", "/api/pairing/browsers/1"), ("GET", "/api/pairing/phone")):
        assert (await thief.request(method, f"{path}?pass={given}")).status_code in (401, 403), path
    assert (await thief.get(f"/api/pairing?pass={given}")).json() == {"access": "none", "on_laptop": True}
    later = str(int(expires) + 3600)
    for wrong in (f"{later}.{signature}", f"{expires}.{'0' * 64}", expires, f"{expires}.", "", "%C3%A9", f"{given}0",
                  given.upper(), f"{given}&pass="):
        assert (await thief.get(f"{photo}?pass={wrong}")).status_code == 401, wrong
    assert (await thief.get(f"{photo}?pass={given}", headers={KEY_HEADER: "a" * 43})).status_code == 401

    set_now(DEFAULT_NOW + READ_PASS_LIFETIME - timedelta(seconds=1))
    assert (await thief.get(f"{photo}?pass={given}")).status_code == 200
    set_now(DEFAULT_NOW + READ_PASS_LIFETIME)
    assert (await thief.get(f"{photo}?pass={given}")).status_code == 401
    assert (await browser.get(photo)).status_code == 200


async def test_a_pass_opens_nothing_without_its_own_browsers_cookie(browser, opened, client, phone, media_dir):
    photo = f"/media/{'a' * 32}.png"
    (media_dir / f"{'a' * 32}.png").write_bytes(b"x")
    given = (await browser.get("/api/pairing")).json()["read_pass"]
    others = (await client.get("/api/pairing")).json()["read_pass"]
    assert others != given and "read_pass" not in (await phone.get("/api/pairing")).json()

    async with on_the_laptop_listener() as stranger:
        assert (await stranger.get(f"{photo}?pass={given}")).status_code == 401
        stranger.cookies.set(LAPTOP_COOKIE, opened.cookies[LAPTOP_COOKIE])
        assert (await stranger.get(f"{photo}?pass={others}")).status_code == 401
    phone.cookies.set(LAPTOP_COOKIE, opened.cookies[LAPTOP_COOKIE])
    assert (await phone.get(f"{photo}?pass={given}")).status_code == 401


async def test_a_pass_dies_with_its_browser(browser, opened, client, thief, media_dir):
    (media_dir / f"{'a' * 32}.png").write_bytes(b"x")
    given = (await browser.get("/api/pairing")).json()["read_pass"]
    newest = (await client.get("/api/pairing/browsers")).json()[-1]["id"]

    assert (await client.delete(f"/api/pairing/browsers/{newest}")).status_code == 204

    assert (await thief.get(f"/media/{'a' * 32}.png?pass={given}")).status_code == 401


async def test_a_link_opens_the_game_in_one_browser_for_good(browser, session, garden):
    token = await new_link(session, DEFAULT_NOW)
    link = await session.scalar(select(LaptopLink))
    assert link.token_hash == token_hash(token) and link.expires_at == DEFAULT_NOW + LINK_LIFETIME

    r = await exchange(browser, token)

    key = r.json()["key"]
    assert r.status_code == 201 and r.json() == {"access": "local", "key": key} and re.fullmatch("[A-Za-z0-9_-]{43}", key)
    assert list(SimpleCookie(r.headers["set-cookie"])) == ["garden_laptop_5180"]
    cookie = SimpleCookie(r.headers["set-cookie"])[LAPTOP_COOKIE]
    assert (cookie["httponly"], cookie["samesite"], cookie["path"], cookie["domain"]) == (True, "strict", "/", "")
    assert cookie["max-age"] == str(400 * 24 * 3600) and not cookie["secure"]
    assert len({key, cookie.value, token}) == 3 and key not in r.headers["set-cookie"]
    assert (await browser.get("/api/pairing")).json() == {"access": "none", "on_laptop": True}
    assert (await browser.get("/api/garden")).status_code == 401
    browser.headers[KEY_HEADER] = key
    assert (await browser.get("/api/pairing")).json()["access"] == "local"
    assert (await browser.get("/api/garden")).status_code == 200
    assert (await browser.post("/api/pairing/codes")).status_code == 201
    opened = await session.scalar(select(LaptopBrowser).where(LaptopBrowser.token_hash != token_hash(LAPTOP_TOKEN)))
    assert (opened.name, opened.created_at, opened.last_seen) == ("Safari on Mac", DEFAULT_NOW, DEFAULT_NOW)
    assert (opened.token_hash, opened.key_hash) == (token_hash(cookie.value), token_hash(key))
    assert await count(session, LaptopLink) == 0


async def test_a_link_works_once(browser, session):
    token = await new_link(session, DEFAULT_NOW)
    assert (await exchange(browser, token)).status_code == 201

    async with on_the_laptop_listener() as second:
        r = await exchange(second, token)

        assert r.status_code == 403 and r.json() == REFUSED_LINK and "set-cookie" not in r.headers
        assert (await second.get("/api/garden")).status_code == 401


async def test_two_browsers_racing_for_one_link_open_one(browser, session):
    token = await new_link(session, DEFAULT_NOW)

    async with on_the_laptop_listener() as second:
        answers = await asyncio.gather(exchange(browser, token), exchange(second, token))

    assert sorted(r.status_code for r in answers) == [201, 403]
    assert await count(session, LaptopBrowser) == 2


async def test_a_link_expires(browser, session, set_now):
    token = await new_link(session, DEFAULT_NOW)
    set_now(DEFAULT_NOW + LINK_LIFETIME)

    assert (await exchange(browser, token)).status_code == 403

    set_now(DEFAULT_NOW + LINK_LIFETIME - timedelta(seconds=1))
    assert (await exchange(browser, token)).status_code == 201


async def test_a_new_link_replaces_the_last_one(browser, session):
    old, new = await new_link(session, DEFAULT_NOW), await new_link(session, DEFAULT_NOW)

    assert await count(session, LaptopLink) == 1
    assert (await exchange(browser, old)).status_code == 403
    assert (await exchange(browser, new)).status_code == 201


async def test_a_link_is_exchanged_on_the_laptop_listener_only(browser, phone, session):
    token = await new_link(session, DEFAULT_NOW)

    r = await phone.post("/api/pairing/laptop", json={"token": token})

    assert r.status_code == 403 and r.json() == {"detail": "The game is opened from the laptop."}
    assert "set-cookie" not in r.headers
    assert (await exchange(browser, token)).status_code == 201


@pytest.mark.parametrize("headers", [{"origin": "http://evil.example"}, {"sec-fetch-site": "cross-site"},
                                     {"sec-fetch-site": "same-site"}, {REQUEST_HEADER: ""}])
async def test_another_site_cannot_exchange_a_link(browser, session, headers):
    token = await new_link(session, DEFAULT_NOW)

    assert (await browser.post("/api/pairing/laptop", json={"token": token}, headers=headers)).status_code == 403
    assert await count(session, LaptopLink) == 1


@pytest.mark.parametrize("body", [{}, {"token": "short"}, {"token": "a" * 44}, {"token": "!" * 43}, {"code": "123456"}])
async def test_a_link_token_has_one_shape(browser, body):
    r = await browser.post("/api/pairing/laptop", json=body)

    assert r.status_code == 422 and "!" * 43 not in r.text


async def test_a_flood_of_wrong_tokens_never_keeps_the_owners_link_from_working(browser, session, set_now):
    """Another container posts a well-formed wrong token every three seconds for ten minutes. Each fresh link the
    owner makes in that time, and the one after it, opens the game at the first try."""
    async with on_the_laptop_listener() as noisy:
        for second in range(0, 600, 3):
            now = DEFAULT_NOW + timedelta(seconds=second)
            set_now(now)
            refused = await exchange(noisy, "a" * 43)
            assert refused.status_code == 403 and refused.json() == REFUSED_LINK
            if second % 60 == 57:
                async with on_the_laptop_listener() as owner:
                    assert (await exchange(owner, await new_link(session, now))).status_code == 201, second

        assert (await exchange(browser, await new_link(session, now))).status_code == 201
        for _ in range(30):
            assert (await exchange(noisy, "a" * 43)).status_code == 403
    assert await count(session, LaptopBrowser) == 12


async def test_tries_from_the_network_do_not_use_up_the_laptops(browser, phone, session):
    for _ in range(12):
        assert (await phone.post("/api/pairing/laptop", json={"token": "a" * 43})).status_code == 403

    assert (await exchange(browser, await new_link(session, DEFAULT_NOW))).status_code == 201


async def test_no_token_reaches_the_log(browser, session, caplog):
    caplog.set_level("DEBUG")
    token = await new_link(session, DEFAULT_NOW)

    await exchange(browser, "b" * 43)
    opened = await exchange(browser, token)

    assert "[laptop] link refused" in caplog.text and "[laptop] browser=" in caplog.text
    await browser.get("/api/garden", headers={KEY_HEADER: opened.json()["key"]})
    await browser.get("/api/garden", headers={KEY_HEADER: "c" * 43})
    for secret in (token, "b" * 43, "c" * 43, opened.cookies[LAPTOP_COOKIE], opened.json()["key"], token_hash(token)):
        assert secret not in caplog.text


async def test_an_opened_browser_uses_a_link_up_and_keeps_its_cookie(client, session):
    token = await new_link(session, DEFAULT_NOW)

    r = await exchange(client, token)

    assert r.status_code == 201 and r.json() == {"access": "local"} and "set-cookie" not in r.headers
    assert await count(session, LaptopBrowser) == 1 and await count(session, LaptopLink) == 0


async def test_a_browser_that_lost_its_key_is_opened_anew_in_place_of_what_it_was(browser, opened, session):
    del browser.headers[KEY_HEADER]
    assert (await browser.get("/api/garden")).status_code == 401

    again = await open_game(browser, session)

    assert again.cookies[LAPTOP_COOKIE] != opened.cookies[LAPTOP_COOKIE] and again.json()["key"] != opened.json()["key"]
    assert (await browser.get("/api/garden")).status_code == 200
    assert await count(session, LaptopBrowser) == 2
    assert not await session.scalar(
        select(LaptopBrowser).where(LaptopBrowser.token_hash == token_hash(opened.cookies[LAPTOP_COOKIE]))
    )


async def test_a_browser_whose_cookie_was_overwritten_is_opened_anew_in_place_of_what_it_was(browser, opened, session):
    browser.cookies.clear()
    browser.cookies.set(LAPTOP_COOKIE, "junk")
    assert (await browser.get("/api/garden")).status_code == 401

    again = await open_game(browser, session)

    assert (await browser.get("/api/garden")).status_code == 200
    assert await count(session, LaptopBrowser) == 2
    keys = set(await session.scalars(select(LaptopBrowser.key_hash)))
    assert token_hash(again.json()["key"]) in keys and token_hash(opened.json()["key"]) not in keys


async def test_a_wrong_link_removes_no_browser(thief, session):
    assert (await exchange(thief, "a" * 43)).status_code == 403
    assert await count(session, LaptopBrowser) == 2


async def test_the_laptop_cookie_and_key_count_on_the_laptop_listener_only(browser, opened, phone):
    token = opened.cookies[LAPTOP_COOKIE]
    phone.headers[KEY_HEADER] = opened.json()["key"]
    network = laptop_cookie("192.168.1.20:5181")

    for cookies in ({LAPTOP_COOKIE: token}, {network: token}, {COOKIE: token}, {LAPTOP_COOKIE: token, COOKIE: token}):
        phone.cookies.clear()
        phone.cookies.update(cookies)
        assert (await phone.get("/api/pairing")).json() == {"access": "none", "on_laptop": False}, cookies
        assert (await phone.get("/api/garden")).status_code == 401, cookies
        assert (await phone.post("/api/pairing/codes")).status_code == 403, cookies
    async with on_the_laptop_listener(**{KEY_HEADER: opened.json()["key"]}) as other:
        other.cookies.set(COOKIE, token)
        assert (await other.get("/api/garden")).status_code == 401


async def test_a_phones_cookie_never_gives_laptop_rights(client, browser, phone, garden):
    paired = await pair(phone, await new_code(client))
    token = paired.cookies[COOKIE]

    browser.cookies.set(LAPTOP_COOKIE, token)
    browser.headers[KEY_HEADER] = token
    assert (await browser.get("/api/pairing")).json() == {"access": "none", "on_laptop": True}
    assert (await browser.post("/api/pairing/codes")).status_code == 403

    browser.cookies.set(COOKIE, token)
    assert (await browser.get("/api/pairing")).json() == {"access": "paired", "on_laptop": True}
    assert (await browser.get("/api/garden")).status_code == 200
    for method, path in LAPTOP_ONLY:
        assert (await browser.request(method, path)).status_code == 403, path


async def test_a_typed_code_on_the_laptop_listener_pairs_like_a_phone_and_no_more(client, browser, session):
    r = await pair(browser, await new_code(client))

    assert r.status_code == 201 and r.json() == {"access": "paired"} and LAPTOP_COOKIE not in r.cookies
    assert (await browser.post("/api/pairing/codes")).status_code == 403
    assert await count(session, PairedDevice) == 1 and await count(session, LaptopBrowser) == 1


async def test_the_laptop_lists_and_removes_its_browsers(client, browser, phone, session, garden):
    await open_game(browser, session)
    await pair(phone, await new_code(client))

    browsers = (await client.get("/api/pairing/browsers")).json()
    assert [(listed["name"], listed["expired"]) for listed in browsers] == [("Chrome on Mac", False), ("Safari on Mac", False)]
    assert (await phone.get("/api/pairing/browsers")).status_code == 403
    assert (await phone.delete(f"/api/pairing/browsers/{browsers[1]['id']}")).status_code == 403

    assert (await client.delete(f"/api/pairing/browsers/{browsers[1]['id']}")).status_code == 204
    assert (await client.delete(f"/api/pairing/browsers/{browsers[1]['id']}")).status_code == 404

    assert (await browser.get("/api/garden")).status_code == 401
    assert (await browser.post("/api/pairing/codes")).status_code == 403
    assert (await phone.get("/api/garden")).status_code == 200
    assert [device["name"] for device in (await client.get("/api/pairing/devices")).json()] == ["Safari on iPhone"]


async def test_a_refused_laptop_cookie_is_deleted_as_it_was_set(browser, opened, phone, session):
    await session.execute(LaptopBrowser.__table__.delete().where(LaptopBrowser.token_hash != token_hash(LAPTOP_TOKEN)))
    await session.commit()

    r = await browser.get("/api/garden")

    flags = ("path", "domain", "httponly", "samesite", "secure")
    assert list(SimpleCookie(r.headers["set-cookie"])) == [LAPTOP_COOKIE]
    deleted, was = SimpleCookie(r.headers["set-cookie"])[LAPTOP_COOKIE], SimpleCookie(opened.headers["set-cookie"])[LAPTOP_COOKIE]
    assert r.status_code == 401 and (deleted.value, deleted["max-age"]) == ("", "0")
    assert [deleted[flag] for flag in flags] == [was[flag] for flag in flags]
    sent = {"cookie": f"{LAPTOP_COOKIE}={opened.cookies[LAPTOP_COOKIE]}"}
    assert "set-cookie" not in (await phone.get("/api/garden", headers=sent)).headers


@pytest.mark.parametrize("name", ["garden_laptop", "garden_laptop_5190", "garden_laptop_80", "garden_laptop_51800"])
async def test_another_stacks_cookie_is_neither_read_nor_deleted(browser, opened, client, name):
    """A browser sends this game every cookie it holds for the host, the development stack's among them."""
    async with on_the_laptop_listener() as other:
        for value in (opened.cookies[LAPTOP_COOKIE], LAPTOP_TOKEN, "unknown"):
            r = await other.get("/api/garden", headers={"cookie": f"{name}={value}", KEY_HEADER: opened.json()["key"]})
            assert r.status_code == 401 and "set-cookie" not in r.headers, value

    browser.cookies.set(name, "unknown")
    r = await browser.get("/api/garden")
    assert r.status_code == 200 and "set-cookie" not in r.headers


async def test_the_owners_cookie_survives_a_request_that_could_not_send_the_key(browser, opened, media_dir):
    """An <img> whose pass has run out, or a tab that lost its storage: the answer is 401 and the cookie stays."""
    del browser.headers[KEY_HEADER]

    for path in ("/api/garden", f"/media/{'a' * 32}.png", "/api/pairing/phone.svg?pass=1.0"):
        r = await browser.get(path)
        assert r.status_code in (401, 403) and "set-cookie" not in r.headers, path


@pytest.mark.parametrize("host", ["localhost:5180x", "localhost:99999", "localhost:", "localhost:-1"])
async def test_a_host_with_a_port_that_is_no_port_is_refused_or_read_plainly(browser, host):
    r = await browser.get("/api/pairing", headers={"host": host})

    assert (r.status_code, r.json()) in ((400, {"detail": "Unknown host."}), (200, {"access": "none", "on_laptop": True}))


async def test_a_browser_lapses_like_a_phone(browser, session, garden, set_now):
    await open_game(browser, session)

    set_now(DEFAULT_NOW + IDLE_LIFETIME - timedelta(minutes=1))
    assert (await browser.get("/api/garden")).status_code == 200
    assert await session.scalar(
        select(LaptopBrowser.last_seen).where(LaptopBrowser.token_hash != token_hash(LAPTOP_TOKEN))
    ) == DEFAULT_NOW + IDLE_LIFETIME - timedelta(minutes=1)

    set_now(DEFAULT_NOW + 2 * IDLE_LIFETIME - timedelta(minutes=1))
    assert (await browser.get("/api/garden")).status_code == 401


async def test_a_browser_opened_longer_ago_than_its_lifetime_is_refused(browser, session, garden, set_now):
    await open_game(browser, session)
    for days in (50, 100, 150, 200, 250, 300, 350, 399):
        set_now(DEFAULT_NOW + timedelta(days=days))
        assert (await browser.get("/api/garden")).status_code == 200, days

    set_now(DEFAULT_NOW + DEVICE_LIFETIME)

    assert (await browser.get("/api/garden")).status_code == 401


async def test_nothing_is_the_laptop_before_start_up_makes_the_secret(client, garden):
    app.state.ingress_secret = None

    assert (await client.get("/api/garden")).status_code == 401
    assert (await client.post("/api/pairing/laptop", json={"token": "a" * 43})).status_code == 403


@pytest.fixture
def schema_refusal():
    app.state.schema_refusal = "schema 0028, code 0029"
    yield app.state.schema_refusal
    app.state.schema_refusal = None


async def test_while_the_schema_disagrees_nobody_is_looked_up(client, browser, schema_refusal, monkeypatch):
    monkeypatch.setattr(gate, "paired_device", None)

    for asking in (client, browser):
        for path in ("/api/garden", "/api/pairing", "/api/health", "/media/1"):
            r = await asking.get(path, headers={"cookie": f"{LAPTOP_COOKIE}=stale"})
            assert r.status_code == 503 and r.json() == {"detail": schema_refusal}


@pytest.mark.parametrize(("headers", "status"), [
    ({"host": "evil.example"}, 400), ({"host": "garden.example:5180"}, 400), ({"origin": "http://evil.example"}, 403),
    ({"sec-fetch-site": "cross-site"}, 403), ({"sec-fetch-site": "same-site"}, 403), ({REQUEST_HEADER: ""}, 403),
])
async def test_while_the_schema_disagrees_an_unknown_host_or_another_site_learns_nothing_of_it(
    client, browser, phone, schema_refusal, headers, status
):
    for asking in (client, browser, phone):
        r = await asking.get("/api/garden", headers=headers)
        assert r.status_code == status and "schema" not in r.text and "00" not in r.text


async def test_the_command_prints_one_token_and_stores_only_its_hash(client, session):
    env = {**os.environ, "DATABASE_URL": settings.test_database_url}

    ran = await asyncio.to_thread(
        subprocess.run, [sys.executable, "-m", "app.pairing.laptop_link"], cwd=BACKEND, env=env, capture_output=True,  # noqa: S603  # this interpreter with fixed arguments
        text=True,
    )

    assert ran.returncode == 0 and ran.stderr == "" and re.fullmatch(r"[A-Za-z0-9_-]{43}\n", ran.stdout)
    async with AsyncSession(session.bind) as fresh:
        link = await fresh.scalar(select(LaptopLink))
    assert link.token_hash == token_hash(ran.stdout.strip()) and ran.stdout.strip() not in link.token_hash
    assert timedelta() < link.expires_at - datetime.now(UTC) <= LINK_LIFETIME
