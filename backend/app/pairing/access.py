import hashlib
import hmac
import ipaddress
import re
import secrets
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from enum import StrEnum
from urllib.parse import urlsplit

from fastapi import HTTPException, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import LaptopBrowser, LaptopLink, PairedDevice

# Docker Desktop hides the client's address, so the frontend server says which of its two listeners a request came
# in on. It replaces this header on every request before proxying: the loopback listener's value carries a secret
# the backend made at start-up, so it cannot be forged by a client, and every other request is marked "lan".
# The listener alone grants nothing: other containers on the laptop can reach it too. Laptop rights also need what
# a browser gets by exchanging a link from bin/open-game, which only someone who runs Docker here can make: a cookie
# and a key. A browser sends a cookie to every port of its host, so any other server on localhost that the owner's
# browser visits is handed it. The key is kept in the page's own storage, which is per origin (scheme, host and
# port), and sent in a header by the game's own requests, so no other port ever sees it. Neither works alone.
INGRESS_HEADER = "x-garden-ingress"
COOKIE = "garden_device"
LAPTOP_COOKIE = "garden_laptop"
KEY_HEADER = "x-garden-laptop"
# An <img> or a download link cannot send the key, so the page puts a pass in the URL instead: an expiry time signed
# with the stored hash of the browser's key. It opens header-less reads only, with the cookie, until it expires.
# The page asks for a fresh one every few minutes; the lifetime is as long as it is because an <img> keeps the URL
# it was drawn with, and one scrolled into view hours later must still load.
READ_PARAM = "pass"
READ_PASS_LIFETIME = timedelta(hours=12)
READ_PASS_SHAPE = re.compile(r"^([0-9]{1,12})\.([0-9a-f]{64})$")
LINK_LIFETIME = timedelta(minutes=2)
DEVICE_LIFETIME = timedelta(days=400)
IDLE_LIFETIME = timedelta(days=60)
SEEN_EVERY = timedelta(hours=1)
CODE_LIFETIME = timedelta(minutes=5)
WRONG_GUESSES = 5
ATTEMPTS_PER_MINUTE = 10
PLATFORMS = (("iPhone", "iPhone"), ("iPad", "iPad"), ("Android", "Android"), ("Macintosh", "Mac"),
             ("Windows", "Windows PC"), ("CrOS", "Chromebook"), ("Linux", "Linux"))
BROWSERS = (("EdgiOS|Edg/", "Edge"), ("CriOS|Chrome/", "Chrome"), ("FxiOS|Firefox/", "Firefox"), ("Safari/", "Safari"))


class Access(StrEnum):
    local = "local"
    paired = "paired"
    none = "none"


def from_laptop(ingress: str | None, secret: str | None) -> bool:
    """Only an exact match with the loopback listener's value counts; anything else, or no secret, is the network."""
    return secret is not None and ingress is not None and hmac.compare_digest(ingress, f"local {secret}")


def set_device_cookie(response: Response, token: str, max_age: int, name: str = COOKIE) -> None:
    """Writes a cookie the one way, so deleting it (no token, no age) matches its name, path, domain and flags.
    A phone's is Secure. The laptop's is set and sent on its plain-HTTP loopback listener only, where some browsers
    drop a Secure cookie. The path is the whole site because both /api and /media read it."""
    response.set_cookie(name, token, max_age=max_age, path="/", httponly=True, samesite="strict", secure=name == COOKIE)


def laptop_cookie(host: str) -> str:
    """The laptop cookie's name on this stack. A browser keeps one set of cookies for a host whatever the port, so
    each stack names its cookie after its own port: a second stack on the same host never reads this one's cookie,
    and so never deletes it as one it does not know."""
    return f"{LAPTOP_COOKIE}_{urlsplit(f'//{host}').port or 80}"


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def allowed_host(host: str) -> bool:
    """The laptop by name or address, a private address on the home network, or a .local name. Any other name could
    be a rebound DNS name pointing a hostile page at this server."""
    try:
        split = urlsplit(f"//{host}")
        # Reading the port refuses one that is not a number, which laptop_cookie would trip over later.
        name, _ = split.hostname, split.port
    except ValueError:
        return False
    if name is None:
        return False
    if name == "localhost" or name.endswith(".local"):
        return True
    try:
        address = ipaddress.ip_address(name)
    except ValueError:
        return False
    return address.is_loopback or address.is_private


def cross_site(fetch_site: str | None, origin: str | None, host: str | None, local: bool) -> bool:
    """Browsers send Sec-Fetch-Site on every request and Origin on writes, and each is checked whenever it is sent.
    Nothing here is meant to be reached from another site, read or write. The laptop's listener is plain HTTP and
    the network's is HTTPS, so an Origin must match the scheme as well as the host."""
    if origin is not None and origin != f"{'http' if local else 'https'}://{host}":
        return True
    return fetch_site is not None and fetch_site not in ("same-origin", "none")


def device_name(user_agent: str) -> str:
    platform = next((name for mark, name in PLATFORMS if mark in user_agent), None)
    browser = next((name for marks, name in BROWSERS if re.search(marks, user_agent)), None)
    if platform is None:
        return browser or "Unknown device"
    return f"{browser} on {platform}" if browser else platform


def read_pass(browser: LaptopBrowser, expires: int) -> str:
    signature = hmac.new(bytes.fromhex(browser.key_hash), str(expires).encode(), hashlib.sha256).hexdigest()
    return f"{expires}.{signature}"


def new_read_pass(browser: LaptopBrowser, now: datetime) -> str:
    return read_pass(browser, int((now + READ_PASS_LIFETIME).timestamp()))


def holds_key(browser: LaptopBrowser, key: str) -> bool:
    return hmac.compare_digest(token_hash(key), browser.key_hash)


def holds_read_pass(browser: LaptopBrowser, given: str, now: datetime) -> bool:
    shape = READ_PASS_SHAPE.match(given)
    return (shape is not None and now.timestamp() < int(shape[1])
            and hmac.compare_digest(given, read_pass(browser, int(shape[1]))))


@dataclass
class Attempts:
    """Every client reaches the backend through the same proxy with no address of its own, so tries are limited
    across all of them."""

    times: deque[datetime] = field(default_factory=deque)

    def take(self, now: datetime) -> None:
        while self.times and now - self.times[0] >= timedelta(minutes=1):
            self.times.popleft()
        if len(self.times) >= ATTEMPTS_PER_MINUTE:
            raise HTTPException(429, "Too many tries. Wait a minute and try again.")
        self.times.append(now)


@dataclass
class PairingCodes:
    """One challenge at a time, in process memory: a restart forgets it and the laptop shows a new one. It has two
    secrets. The 6-digit code is typed on the phone; every device reaches the backend through the same proxy with no
    address of its own, so typed attempts are limited across all of them and the code dies after WRONG_GUESSES
    wrong ones, which a hostile device can force. The token rides in the laptop's QR code: it is far too long to
    guess, so it has no attempt limit, and noise against the typed code cannot stop the owner pairing with it.
    Issuing a challenge, which only the laptop can, starts a fresh attempt window."""

    challenge: int = 0
    code: str | None = None
    token: str | None = None
    expires_at: datetime | None = None
    wrong: int = 0
    attempts: Attempts = field(default_factory=Attempts)

    def issue(self, now: datetime) -> tuple[int, str, str, datetime]:
        self.challenge += 1
        self.code, self.token = f"{secrets.randbelow(10**6):06d}", secrets.token_urlsafe(32)
        self.expires_at, self.wrong = now + CODE_LIFETIME, 0
        self.attempts.times.clear()
        return self.challenge, self.code, self.token, self.expires_at

    def seconds_left(self, now: datetime, challenge: int | None = None) -> int | None:
        if self.token is None or now >= self.expires_at or challenge not in (None, self.challenge):
            return None
        return int((self.expires_at - now).total_seconds())

    def close(self) -> None:
        self.code = self.token = self.expires_at = None

    def redeem_token(self, token: str, now: datetime) -> bool:
        if self.seconds_left(now) is None or not hmac.compare_digest(token.encode(), self.token.encode()):
            return False
        self.close()
        return True

    def redeem(self, code: str, now: datetime) -> bool:
        self.attempts.take(now)
        if self.seconds_left(now) is None or self.code is None:
            return False
        if hmac.compare_digest(code.encode(), self.code.encode()):
            self.close()
            return True
        self.wrong += 1
        if self.wrong >= WRONG_GUESSES:
            self.code = None
        return False


codes = PairingCodes()

type Device = PairedDevice | LaptopBrowser


def expired(device: Device, now: datetime) -> bool:
    """A device pairs for DEVICE_LIFETIME, and lapses sooner if it goes unseen for IDLE_LIFETIME, so a lost phone
    does not keep its way in for a year. A browser on the laptop lapses the same way."""
    return now - device.created_at >= DEVICE_LIFETIME or now - device.last_seen >= IDLE_LIFETIME


async def paired_device[D: Device](session: AsyncSession, kind: type[D], token: str, now: datetime) -> D | None:
    device = await session.scalar(select(kind).where(kind.token_hash == token_hash(token)))
    return None if device is None or expired(device, now) else device


async def new_device[D: Device](
    session: AsyncSession, kind: type[D], user_agent: str, now: datetime, **more: str
) -> tuple[D, str]:
    """Stores a device under the hash of a new token and returns it with the token, which only its cookie keeps."""
    token = secrets.token_urlsafe(32)
    device = kind(token_hash=token_hash(token), name=device_name(user_agent), created_at=now, last_seen=now, **more)
    session.add(device)
    await session.flush()
    return device, token


async def new_link(session: AsyncSession, now: datetime) -> str:
    """The token of a new one-time link, which replaces any earlier one. Only its hash is stored. This is run by
    bin/open-game inside the backend's container and has no route."""
    token = secrets.token_urlsafe(32)
    await session.execute(delete(LaptopLink))
    session.add(LaptopLink(token_hash=token_hash(token), expires_at=now + LINK_LIFETIME))
    await session.commit()
    return token


async def redeem_link(session: AsyncSession, token: str, now: datetime) -> bool:
    """Uses the link up in the caller's transaction. Of two requests with the same token, the second one's delete
    waits for the first and then finds no row. Tries are not limited: the token is 256 bits, so guessing is
    hopeless without a limit, and a limit shared by every client on the laptop would let any of them keep the
    owner's own link from working. A wrong try costs one read of a table of at most one row."""
    given = token_hash(token)
    for link in (await session.scalars(select(LaptopLink).where(LaptopLink.expires_at > now))).all():
        if hmac.compare_digest(link.token_hash, given):
            used = await session.execute(delete(LaptopLink).where(LaptopLink.id == link.id))
            return used.rowcount == 1
    return False


def require_local(request: Request) -> None:
    if request.state.access is not Access.local:
        raise HTTPException(403, "Pairing is managed from the laptop.")


def require_laptop_listener(request: Request) -> None:
    if not request.state.on_laptop:
        raise HTTPException(403, "The game is opened from the laptop.")


def require_paired(request: Request) -> None:
    if request.state.access is Access.none:
        raise HTTPException(401, "Pair this device first.")
