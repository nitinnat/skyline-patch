"""Conformance with specs/laptop: the one-time link and the laptop's browsers, replayed against the real gate through
the HTTP routes. After every step each browser is asked on both listeners, and what the gate answers must be what
the spec's `Rights` gives: laptop rights for a browser a link opened, on the laptop's listener, and nothing else.
Whoever copied a browser's cookie replays it without that browser's key, and must be answered as `Replays` says."""

from pathlib import Path

from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, select

from app.gate import REQUEST_HEADER
from app.main import app
from app.models import LaptopBrowser, LaptopLink
from app.pairing.access import INGRESS_HEADER, KEY_HEADER, LINK_LIFETIME, laptop_cookie, new_link, token_hash
from tests.conftest import DEFAULT_NOW, LAPTOP, LAPTOP_KEY, LAPTOP_TOKEN
from tests.tla import load
from tests.tla_requests import follow

GRAPH = Path(__file__).parent / "laptop.tla.json"
LIFE, MAX_TIME, MAX_LINKS = 1, 2, 2
TICK = LINK_LIFETIME / LIFE
LISTENERS = {"laptop": ("http://localhost:5180", LAPTOP), "network": ("https://192.168.1.20:5181", "lan")}
BROWSERS = ("other", "owner")
LAPTOP_COOKIE = laptop_cookie("localhost:5180")
NOT_THE_FIXTURES = LaptopBrowser.token_hash != token_hash(LAPTOP_TOKEN)


class Laptop:
    """The game with what the spec leaves to its reader: the clock, how many links were made, the token of the last
    one, the cookie and the key each browser keeps, which it goes on sending after the laptop removes it, and the
    cookies another server on the laptop has been sent."""

    def __init__(self, laptop, session, set_now) -> None:
        self.laptop, self.session, self.set_now = laptop, session, set_now

    async def reset(self, _start: dict) -> None:
        await self.session.execute(delete(LaptopLink))
        await self.session.execute(delete(LaptopBrowser).where(NOT_THE_FIXTURES))
        await self.session.commit()
        self.now, self.links, self.token, self.cookies, self.keys, self.copied = 0, 0, "a" * 43, {}, {}, set()
        self.set_now(DEFAULT_NOW)

    async def send(self, listener: str, method: str, path: str, cookie: str | None, key: str | None, **sent):
        url, ingress = LISTENERS[listener]
        headers = {INGRESS_HEADER: ingress, REQUEST_HEADER: "1"}
        if cookie is not None:
            headers["cookie"] = f"{LAPTOP_COOKIE}={cookie}"
        if key is not None:
            headers[KEY_HEADER] = key
        async with AsyncClient(transport=ASGITransport(app=app), base_url=url, headers=headers) as client:
            return await client.request(method, path, **sent)

    async def ask(self, browser: str, listener: str, method: str, path: str, **sent):
        return await self.send(listener, method, path, self.cookies.get(browser), self.keys.get(browser), **sent)

    async def holds(self) -> list[str]:
        self.session.expire_all()
        stored = set(await self.session.scalars(select(LaptopBrowser.token_hash).where(NOT_THE_FIXTURES)))
        return [browser for browser in BROWSERS if token_hash(self.cookies.get(browser, "")) in stored]

    async def step(self, action: dict) -> None:
        at = DEFAULT_NOW + self.now * TICK
        if action["type"] == "tick":
            self.now = min(self.now + 1, MAX_TIME)
            self.set_now(DEFAULT_NOW + self.now * TICK)
        elif action["type"] == "mint":
            if self.links < MAX_LINKS and self.now + LIFE <= MAX_TIME:
                self.token, self.links = await new_link(self.session, at), self.links + 1
        elif action["type"] == "exchange":
            r = await self.ask(action["browser"], action["listener"], "POST", "/api/pairing/laptop", json={"token": self.token})
            assert r.status_code in (201, 403)
            if LAPTOP_COOKIE in r.cookies:
                self.cookies[action["browser"]], self.keys[action["browser"]] = r.cookies[LAPTOP_COOKIE], r.json()["key"]
        elif action["type"] == "copy":
            if action["browser"] in await self.holds():
                self.copied.add(action["browser"])
        else:
            stored = select(LaptopBrowser.id).where(LaptopBrowser.token_hash == token_hash(self.cookies.get(action["browser"], "")))
            for browser_id in await self.session.scalars(stored):
                assert (await self.laptop.delete(f"/api/pairing/browsers/{browser_id}")).status_code == 204

    async def replays_open_nothing(self, browser: str) -> None:
        """The copier sends the cookie with no key, with every key that is not that browser's own, and with the
        cookie's own value as the key."""
        cookie = self.cookies[browser]
        others = [self.keys.get(other) for other in BROWSERS if other != browser]
        for key in (None, *others, LAPTOP_KEY, cookie, "a" * 43):
            if key == self.keys[browser]:
                continue
            for listener in LISTENERS:
                asked = await self.send(listener, "GET", "/api/pairing", cookie, key)
                assert asked.json() == {"access": "none", "on_laptop": listener == "laptop"}, (browser, listener, key)
                assert (await self.send(listener, "GET", "/api/garden", cookie, key)).status_code == 401
                assert (await self.send(listener, "GET", "/api/pairing/browsers", cookie, key)).status_code == 403
                assert (await self.send(listener, "GET", "/media/1", cookie, key)).status_code == 401

    async def view(self) -> dict:
        holds = await self.holds()
        for browser in BROWSERS:
            for listener in LISTENERS:
                rights = "local" if listener == "laptop" and browser in holds else "none"
                asked = (await self.ask(browser, listener, "GET", "/api/pairing")).json()
                assert (asked["access"], asked["on_laptop"], "read_pass" in asked) == (rights, listener == "laptop", rights == "local")
                assert (await self.ask(browser, listener, "GET", "/api/garden")).status_code == (404 if rights == "local" else 401)
                assert (await self.ask(browser, listener, "GET", "/api/pairing/browsers")).status_code == (200 if rights == "local" else 403)
        for browser in self.copied:
            await self.replays_open_nothing(browser)
        link = await self.session.scalar(select(LaptopLink))
        return {
            "now": self.now,
            "link": self.links,
            "live": link is not None,
            "expires": round((link.expires_at - DEFAULT_NOW) / TICK) if link else 0,
            "holds": holds,
            "copied": sorted(self.copied),
        }


async def test_laptop_rights_follow_the_spec(client, session, set_now):
    laptop = Laptop(client, session, set_now)

    replayed = await follow(load(GRAPH), laptop.reset, laptop.step, laptop.view)

    assert replayed["states"] >= 112 and replayed["transitions"] >= 467 and replayed["replays"] >= 1120 and replayed["ignored"] >= 653
