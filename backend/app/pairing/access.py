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
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import PairedDevice

# Docker Desktop hides the client's address, so the frontend server says which of its two listeners a request came
# in on. It replaces this header on every request before proxying: the loopback listener's value carries a secret
# the backend made at start-up, so it cannot be forged by a client, and every other request is marked "lan".
INGRESS_HEADER = "x-garden-ingress"
COOKIE = "garden_device"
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


def set_device_cookie(response: Response, token: str, max_age: int) -> None:
    """Writes the cookie the one way, so deleting it (no token, no age) matches its name, path, domain and flags."""
    response.set_cookie(COOKIE, token, max_age=max_age, path="/", httponly=True, samesite="strict", secure=True)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def allowed_host(host: str) -> bool:
    """The laptop by name or address, a private address on the home network, or a .local name. Any other name could
    be a rebound DNS name pointing a hostile page at this server."""
    try:
        name = urlsplit(f"//{host}").hostname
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
    attempts: deque[datetime] = field(default_factory=deque)

    def issue(self, now: datetime) -> tuple[int, str, str, datetime]:
        self.challenge += 1
        self.code, self.token = f"{secrets.randbelow(10**6):06d}", secrets.token_urlsafe(32)
        self.expires_at, self.wrong = now + CODE_LIFETIME, 0
        self.attempts.clear()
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
        while self.attempts and now - self.attempts[0] >= timedelta(minutes=1):
            self.attempts.popleft()
        if len(self.attempts) >= ATTEMPTS_PER_MINUTE:
            raise HTTPException(429, "Too many tries. Wait a minute and try again.")
        self.attempts.append(now)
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


def expired(device: PairedDevice, now: datetime) -> bool:
    """A device pairs for DEVICE_LIFETIME, and lapses sooner if it goes unseen for IDLE_LIFETIME, so a lost phone
    does not keep its way in for a year."""
    return now - device.created_at >= DEVICE_LIFETIME or now - device.last_seen >= IDLE_LIFETIME


async def paired_device(session: AsyncSession, token: str, now: datetime) -> PairedDevice | None:
    device = await session.scalar(select(PairedDevice).where(PairedDevice.token_hash == token_hash(token)))
    return None if device is None or expired(device, now) else device


def require_local(request: Request) -> None:
    if request.state.access is not Access.local:
        raise HTTPException(403, "Pairing is managed from the laptop.")


def require_paired(request: Request) -> None:
    if request.state.access is Access.none:
        raise HTTPException(401, "Pair this device first.")
