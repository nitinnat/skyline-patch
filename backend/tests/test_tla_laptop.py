"""Conformance with specs/laptop: the one-time link and the laptop's browsers, replayed against the real gate through
the HTTP routes. After every step each browser is asked on both listeners, and what the gate answers must be what
the spec's `Rights` gives: laptop rights for a browser a link opened, on the laptop's listener, and nothing else."""

from pathlib import Path

from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, select

from app.gate import REQUEST_HEADER
from app.main import app
from app.models import LaptopBrowser, LaptopLink
from app.pairing.access import INGRESS_HEADER, LAPTOP_COOKIE, LINK_LIFETIME, link_attempts, new_link, token_hash
from tests.conftest import DEFAULT_NOW, LAPTOP, LAPTOP_TOKEN
from tests.tla import load
from tests.tla_requests import follow

GRAPH = Path(__file__).parent / "laptop.tla.json"
LIFE, MAX_TIME, MAX_LINKS = 1, 2, 2
TICK = LINK_LIFETIME / LIFE
LISTENERS = {"laptop": ("http://localhost:5180", LAPTOP), "network": ("https://192.168.1.20:5181", "lan")}
BROWSERS = ("other", "owner")
NOT_THE_FIXTURES = LaptopBrowser.token_hash != token_hash(LAPTOP_TOKEN)


class Laptop:
    """The game with what the spec leaves to its reader: the clock, how many links were made, the token of the last
    one, and the cookie each browser keeps, which it goes on sending after the laptop removes it."""

    def __init__(self, laptop, session, set_now) -> None:
        self.laptop, self.session, self.set_now = laptop, session, set_now

    async def reset(self, _start: dict) -> None:
        await self.session.execute(delete(LaptopLink))
        await self.session.execute(delete(LaptopBrowser).where(NOT_THE_FIXTURES))
        await self.session.commit()
        link_attempts.__init__()
        self.now, self.links, self.token, self.cookies = 0, 0, "a" * 43, {}
        self.set_now(DEFAULT_NOW)

    async def ask(self, browser: str, listener: str, method: str, path: str, **sent):
        url, ingress = LISTENERS[listener]
        headers = {INGRESS_HEADER: ingress, REQUEST_HEADER: "1"}
        if browser in self.cookies:
            headers["cookie"] = f"{LAPTOP_COOKIE}={self.cookies[browser]}"
        async with AsyncClient(transport=ASGITransport(app=app), base_url=url, headers=headers) as client:
            return await client.request(method, path, **sent)

    async def step(self, action: dict) -> None:
        at = DEFAULT_NOW + self.now * TICK
        if action["type"] == "tick":
            self.now = min(self.now + 1, MAX_TIME)
            self.set_now(DEFAULT_NOW + self.now * TICK)
        elif action["type"] == "mint":
            if self.links < MAX_LINKS and self.now + LIFE <= MAX_TIME:
                self.token, self.links = await new_link(self.session, at), self.links + 1
        elif action["type"] == "exchange":
            link_attempts.__init__()
            r = await self.ask(action["browser"], action["listener"], "POST", "/api/pairing/laptop", json={"token": self.token})
            assert r.status_code in (201, 403)
            if LAPTOP_COOKIE in r.cookies:
                self.cookies[action["browser"]] = r.cookies[LAPTOP_COOKIE]
        else:
            stored = select(LaptopBrowser.id).where(LaptopBrowser.token_hash == token_hash(self.cookies.get(action["browser"], "")))
            for browser_id in await self.session.scalars(stored):
                assert (await self.laptop.delete(f"/api/pairing/browsers/{browser_id}")).status_code == 204

    async def view(self) -> dict:
        self.session.expire_all()
        stored = set(await self.session.scalars(select(LaptopBrowser.token_hash).where(NOT_THE_FIXTURES)))
        holds = [browser for browser in BROWSERS if token_hash(self.cookies.get(browser, "")) in stored]
        for browser in BROWSERS:
            for listener in LISTENERS:
                rights = "local" if listener == "laptop" and browser in holds else "none"
                on_laptop = listener == "laptop"
                asked = await self.ask(browser, listener, "GET", "/api/pairing")
                assert asked.json() == {"access": rights, "on_laptop": on_laptop}, (browser, listener)
                assert (await self.ask(browser, listener, "GET", "/api/garden")).status_code == (404 if rights == "local" else 401)
                assert (await self.ask(browser, listener, "GET", "/api/pairing/browsers")).status_code == (200 if rights == "local" else 403)
        link = await self.session.scalar(select(LaptopLink))
        return {
            "now": self.now,
            "link": self.links,
            "live": link is not None,
            "expires": round((link.expires_at - DEFAULT_NOW) / TICK) if link else 0,
            "holds": holds,
        }


async def test_laptop_rights_follow_the_spec(client, session, set_now):
    laptop = Laptop(client, session, set_now)

    replayed = await follow(load(GRAPH), laptop.reset, laptop.step, laptop.view)

    assert replayed["states"] >= 44 and replayed["transitions"] >= 171 and replayed["replays"] >= 352 and replayed["ignored"] >= 181
