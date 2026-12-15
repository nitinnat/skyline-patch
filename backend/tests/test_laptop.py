"""Reaching the laptop's listener is not being the laptop: other containers on the machine can reach it too. Laptop
rights also take the cookie a browser gets for a one-time link, which only bin/open-game makes."""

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

from app.config import settings
from app import gate
from app.gate import OPEN, REQUEST_HEADER
from app.main import app
from app.models import LaptopBrowser, LaptopLink, PairedDevice
from app.pairing.access import (
    COOKIE, DEVICE_LIFETIME, IDLE_LIFETIME, INGRESS_HEADER, LAPTOP_COOKIE, LINK_LIFETIME, new_link, require_local,
    token_hash,
)
from tests.conftest import DEFAULT_NOW, LAPTOP, LAPTOP_TOKEN
from tests.test_pairing import new_code, pair, phone  # noqa: F401

MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15"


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
REFUSED_LINK = {"detail": "That link has been used or has expired. Run bin/open-game again."}


def on_the_laptop_listener(**headers: str) -> AsyncClient:
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://localhost:5180",
                       headers={INGRESS_HEADER: LAPTOP, REQUEST_HEADER: "1", "user-agent": MAC, **headers})


@pytest.fixture
async def browser(client):
    """A browser on the laptop that has not been opened with bin/open-game. Another container that reaches the
    published port looks the same to the game."""
    async with on_the_laptop_listener() as browser:
        yield browser


async def exchange(browser, token: str):
    return await browser.post("/api/pairing/laptop", json={"token": token})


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


async def test_a_link_opens_the_game_in_one_browser_for_good(browser, session, garden):
    token = await new_link(session, DEFAULT_NOW)
    link = await session.scalar(select(LaptopLink))
    assert link.token_hash == token_hash(token) and link.expires_at == DEFAULT_NOW + LINK_LIFETIME

    r = await exchange(browser, token)

    assert r.status_code == 201 and r.json() == {"access": "local"}
    cookie = SimpleCookie(r.headers["set-cookie"])[LAPTOP_COOKIE]
    assert (cookie["httponly"], cookie["samesite"], cookie["path"], cookie["domain"]) == (True, "strict", "/", "")
    assert cookie["max-age"] == str(400 * 24 * 3600) and not cookie["secure"]
    assert (await browser.get("/api/pairing")).json() == {"access": "local", "on_laptop": True}
    assert (await browser.get("/api/garden")).status_code == 200
    assert (await browser.post("/api/pairing/codes")).status_code == 201
    opened = await session.scalar(select(LaptopBrowser).where(LaptopBrowser.token_hash != token_hash(LAPTOP_TOKEN)))
    assert (opened.name, opened.created_at, opened.last_seen) == ("Safari on Mac", DEFAULT_NOW, DEFAULT_NOW)
    assert opened.token_hash == token_hash(cookie.value) and cookie.value != token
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


async def test_exchanges_are_limited_across_every_client(browser, session, set_now):
    token = await new_link(session, DEFAULT_NOW)
    for _ in range(10):
        assert (await exchange(browser, "a" * 43)).status_code == 403

    limited = await exchange(browser, token)
    assert limited.status_code == 429 and limited.json() == {"detail": "Too many tries. Wait a minute and try again."}

    set_now(DEFAULT_NOW + timedelta(minutes=1))
    assert (await exchange(browser, token)).status_code == 201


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
    for secret in (token, "b" * 43, opened.cookies[LAPTOP_COOKIE], token_hash(token)):
        assert secret not in caplog.text


async def test_an_opened_browser_uses_a_link_up_and_keeps_its_cookie(client, session):
    token = await new_link(session, DEFAULT_NOW)

    r = await exchange(client, token)

    assert r.status_code == 201 and "set-cookie" not in r.headers
    assert await count(session, LaptopBrowser) == 1 and await count(session, LaptopLink) == 0


async def test_the_laptop_cookie_counts_on_the_laptop_listener_only(browser, phone, session, garden):
    opened = await exchange(browser, await new_link(session, DEFAULT_NOW))
    token = opened.cookies[LAPTOP_COOKIE]

    for cookies in ({LAPTOP_COOKIE: token}, {COOKIE: token}, {LAPTOP_COOKIE: token, COOKIE: token}):
        phone.cookies.clear()
        phone.cookies.update(cookies)
        assert (await phone.get("/api/pairing")).json() == {"access": "none", "on_laptop": False}, cookies
        assert (await phone.get("/api/garden")).status_code == 401, cookies
        assert (await phone.post("/api/pairing/codes")).status_code == 403, cookies
    async with on_the_laptop_listener() as other:
        other.cookies.set(COOKIE, token)
        assert (await other.get("/api/garden")).status_code == 401


async def test_a_phones_cookie_never_gives_laptop_rights(client, browser, phone, garden):
    paired = await pair(phone, await new_code(client))
    token = paired.cookies[COOKIE]

    browser.cookies.set(LAPTOP_COOKIE, token)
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
    await exchange(browser, await new_link(session, DEFAULT_NOW))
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


async def test_a_refused_laptop_cookie_is_deleted_as_it_was_set(browser, phone, session, garden):
    opened = await exchange(browser, await new_link(session, DEFAULT_NOW))
    await session.execute(LaptopBrowser.__table__.delete().where(LaptopBrowser.token_hash != token_hash(LAPTOP_TOKEN)))
    await session.commit()
    sent = {"cookie": f"{LAPTOP_COOKIE}={opened.cookies[LAPTOP_COOKIE]}"}

    r = await browser.get("/api/garden", headers=sent)

    flags = ("path", "domain", "httponly", "samesite", "secure")
    deleted, was = SimpleCookie(r.headers["set-cookie"])[LAPTOP_COOKIE], SimpleCookie(opened.headers["set-cookie"])[LAPTOP_COOKIE]
    assert r.status_code == 401 and (deleted.value, deleted["max-age"]) == ("", "0")
    assert [deleted[flag] for flag in flags] == [was[flag] for flag in flags]
    assert "set-cookie" not in (await phone.get("/api/garden", headers=sent)).headers


async def test_a_browser_lapses_like_a_phone(browser, session, garden, set_now):
    await exchange(browser, await new_link(session, DEFAULT_NOW))

    set_now(DEFAULT_NOW + IDLE_LIFETIME - timedelta(minutes=1))
    assert (await browser.get("/api/garden")).status_code == 200
    assert await session.scalar(
        select(LaptopBrowser.last_seen).where(LaptopBrowser.token_hash != token_hash(LAPTOP_TOKEN))
    ) == DEFAULT_NOW + IDLE_LIFETIME - timedelta(minutes=1)

    set_now(DEFAULT_NOW + 2 * IDLE_LIFETIME - timedelta(minutes=1))
    assert (await browser.get("/api/garden")).status_code == 401


async def test_a_browser_opened_longer_ago_than_its_lifetime_is_refused(browser, session, garden, set_now):
    await exchange(browser, await new_link(session, DEFAULT_NOW))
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
    app.state.schema_refusal = "schema 0026, code 0027"
    yield app.state.schema_refusal
    app.state.schema_refusal = None


async def test_while_the_schema_disagrees_nobody_is_looked_up(client, browser, schema_refusal, monkeypatch):
    monkeypatch.setattr(gate, "paired_device", None)

    for asking in (client, browser):
        r = await asking.get("/api/garden", headers={"cookie": f"{LAPTOP_COOKIE}=stale"})
        assert r.status_code == 503 and r.json() == {"detail": schema_refusal}


async def test_the_command_prints_one_token_and_stores_only_its_hash(client, session):
    env = {**os.environ, "DATABASE_URL": settings.test_database_url}

    ran = await asyncio.to_thread(
        subprocess.run, [sys.executable, "-m", "app.pairing.laptop_link"], cwd=Path(__file__).resolve().parents[1],
        env=env, capture_output=True, text=True,
    )

    assert ran.returncode == 0 and ran.stderr == "" and re.fullmatch(r"[A-Za-z0-9_-]{43}\n", ran.stdout)
    async with AsyncSession(session.bind) as fresh:
        link = await fresh.scalar(select(LaptopLink))
    assert link.token_hash == token_hash(ran.stdout.strip()) and ran.stdout.strip() not in link.token_hash
    assert timedelta() < link.expires_at - datetime.now(UTC) <= LINK_LIFETIME
