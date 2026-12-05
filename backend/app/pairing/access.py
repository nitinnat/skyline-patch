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

from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import get_now, get_session
from app.models import PairedDevice

# Docker Desktop hides the client's address, so the frontend proxy says which of its two listeners a request came
# in on: the one published on the laptop's loopback, or the one published to the home network. It always sets
# this header, overwriting whatever the client sent; the backend itself is not published.
INGRESS_HEADER = "x-garden-ingress"
COOKIE = "garden_device"
COOKIE_MAX_AGE = 400 * 24 * 3600
SEEN_EVERY = timedelta(hours=1)
CODE_LIFETIME = timedelta(minutes=5)
WRONG_GUESSES = 5
ATTEMPTS_PER_MINUTE = 10
UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
PLATFORMS = (("iPhone", "iPhone"), ("iPad", "iPad"), ("Android", "Android"), ("Macintosh", "Mac"),
             ("Windows", "Windows PC"), ("CrOS", "Chromebook"), ("Linux", "Linux"))
BROWSERS = (("EdgiOS|Edg/", "Edge"), ("CriOS|Chrome/", "Chrome"), ("FxiOS|Firefox/", "Firefox"), ("Safari/", "Safari"))


class Access(StrEnum):
    local = "local"
    paired = "paired"
    none = "none"


def is_local(request: Request) -> bool:
    return request.headers.get(INGRESS_HEADER) == "local"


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


def cross_site(request: Request) -> bool:
    """Browsers send Sec-Fetch-Site on every request and Origin on writes; a client that sends neither is not a
    browser that another site could be driving."""
    site = request.headers.get("sec-fetch-site")
    if site is not None:
        return site not in ("same-origin", "none")
    origin = request.headers.get("origin")
    return origin is not None and urlsplit(origin).netloc != request.headers.get("host")


def device_name(user_agent: str) -> str:
    platform = next((name for mark, name in PLATFORMS if mark in user_agent), None)
    browser = next((name for marks, name in BROWSERS if re.search(marks, user_agent)), None)
    if platform is None:
        return browser or "Unknown device"
    return f"{browser} on {platform}" if browser else platform


@dataclass
class PairingCodes:
    """One code at a time, in process memory: a restart forgets it and the laptop shows a new one. Every device
    reaches the backend through the same proxy, so attempts are limited across all of them, and a code dies after
    WRONG_GUESSES wrong ones."""

    code: str | None = None
    expires_at: datetime | None = None
    wrong: int = 0
    attempts: deque[datetime] = field(default_factory=deque)

    def issue(self, now: datetime) -> tuple[str, datetime]:
        self.code, self.expires_at, self.wrong = f"{secrets.randbelow(10**6):06d}", now + CODE_LIFETIME, 0
        return self.code, self.expires_at

    def redeem(self, code: str, now: datetime) -> bool:
        while self.attempts and now - self.attempts[0] >= timedelta(minutes=1):
            self.attempts.popleft()
        if len(self.attempts) >= ATTEMPTS_PER_MINUTE:
            raise HTTPException(429, "Too many tries. Wait a minute and try again.")
        self.attempts.append(now)
        if self.code is None or now >= self.expires_at:
            return False
        if hmac.compare_digest(code, self.code):
            self.code = self.expires_at = None
            return True
        self.wrong += 1
        if self.wrong >= WRONG_GUESSES:
            self.code = self.expires_at = None
        return False


codes = PairingCodes()


async def paired_device(request: Request, session: AsyncSession) -> PairedDevice | None:
    token = request.cookies.get(COOKIE)
    if token is None:
        return None
    return await session.scalar(select(PairedDevice).where(PairedDevice.token_hash == token_hash(token)))


async def access_of(request: Request, session: AsyncSession) -> Access:
    if is_local(request):
        return Access.local
    return Access.paired if await paired_device(request, session) is not None else Access.none


async def require_device(
    request: Request, session: AsyncSession = Depends(get_session), now: datetime = Depends(get_now)
) -> None:
    if is_local(request):
        return
    device = await paired_device(request, session)
    if device is None:
        raise HTTPException(401, "Pair this device first.")
    if now - device.last_seen >= SEEN_EVERY:
        device.last_seen = now
        await session.commit()


def require_local(request: Request) -> None:
    if not is_local(request):
        raise HTTPException(403, "Pairing is managed from the laptop.")
