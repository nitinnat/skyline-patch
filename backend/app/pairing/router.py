import io
import logging
import secrets
from datetime import datetime
from typing import Annotated, Self

import segno
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, StringConstraints, model_validator
from sqlalchemy import delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.deps import get_now, get_session
from app.ids import RowId
from app.local_tls import ca_der, ca_fingerprint, ca_profile, usable_hosts
from app.models import LaptopBrowser, PairedDevice
from app.pairing.access import (
    DEVICE_LIFETIME, KEY_HEADER, Access, Device, codes, expired, laptop_cookie, new_device, new_read_pass, redeem_link,
    require_laptop_listener, require_local, require_paired, set_device_cookie, token_hash,
)

NETWORK_PORT = 5181

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/pairing")


class AccessOut(BaseModel):
    access: Access


class Asking(AccessOut):
    """`on_laptop` tells the laptop's own listener from the network's, so a browser there that has not been opened
    with bin/open-game is told to do that instead of being asked for a phone's code. `read_pass` goes in the URL of
    the laptop's images and downloads, which cannot send the laptop's key; a phone gets none and needs none."""

    on_laptop: bool
    read_pass: str | None = None


class Opened(AccessOut):
    """`key` is the new browser's half of the laptop's rights that is not a cookie. The page keeps it in storage
    only its own origin reads. None for a browser that already had the rights and keeps the key it has."""

    key: str | None = None


Token = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{43}$")]


class CodeIn(BaseModel):
    code: Annotated[str, StringConstraints(pattern=r"^[0-9]{6}$")] | None = None
    token: Token | None = None

    @model_validator(mode="after")
    def one_secret(self) -> Self:
        if (self.code is None) == (self.token is None):
            raise ValueError("Give the code or the QR token.")
        return self


class LinkIn(BaseModel):
    token: Token


class CodeOut(BaseModel):
    """Seconds left rather than a time, so a device whose clock differs from the server's counts down right."""

    id: int
    code: str
    expires_in: int


class CodeLeft(BaseModel):
    expires_in: int | None
    code_works: bool


class PhoneSetup(BaseModel):
    url: str | None
    fingerprint: str


class DeviceOut(BaseModel):
    id: int
    name: str
    created_at: datetime
    last_seen: datetime
    expired: bool


@router.get("", response_model=Asking, response_model_exclude_none=True)
async def read_access(request: Request, now: datetime = Depends(get_now)) -> Asking:
    browser = request.state.browser
    return Asking(access=request.state.access, on_laptop=request.state.on_laptop,
                  read_pass=new_read_pass(browser, now) if browser else None)


@router.post("", response_model=AccessOut, status_code=201)
async def pair(
    body: CodeIn,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> AccessOut:
    redeemed = codes.redeem_token(body.token, now) if body.token else codes.redeem(body.code, now)
    if not redeemed:
        logger.info("[pair] refused by=%s wrong_guesses=%s", "token" if body.token else "code", codes.wrong)
        raise HTTPException(403, "That code is not right, or it has expired. Ask the laptop for a new one.")
    device, token = await new_device(session, PairedDevice, request.headers.get("user-agent", ""), now)
    await session.commit()
    set_device_cookie(response, token, int(DEVICE_LIFETIME.total_seconds()))
    logger.info("[pair] device=%s name=%s", device.id, device.name)
    return AccessOut(access=Access.paired)


@router.post("/laptop", response_model=Opened, response_model_exclude_none=True, status_code=201,
             dependencies=[Depends(require_laptop_listener)])
async def open_on_laptop(
    body: LinkIn,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> Opened:
    """Exchanges the one-time link bin/open-game made for the laptop's cookie and key. A browser that already has
    both uses the link up and keeps them. One that kept only one of the two, its cookie or its key, gets both anew in
    place of the browser it was: the cookie can be lost to another local server overwriting it."""
    if not await redeem_link(session, body.token, now):
        logger.info("[laptop] link refused")
        raise HTTPException(403, "That link has been used or has expired. Run bin/open-game again.")
    key = None
    if request.state.access is not Access.local:
        cookie, key = laptop_cookie(request.headers["host"]), secrets.token_urlsafe(32)
        await session.execute(delete(LaptopBrowser).where(or_(
            LaptopBrowser.token_hash == token_hash(request.cookies.get(cookie, "")),
            LaptopBrowser.key_hash == token_hash(request.headers.get(KEY_HEADER, "")),
        )))
        browser, token = await new_device(
            session, LaptopBrowser, request.headers.get("user-agent", ""), now, key_hash=token_hash(key)
        )
        set_device_cookie(response, token, int(DEVICE_LIFETIME.total_seconds()), cookie)
        logger.info("[laptop] browser=%s name=%s", browser.id, browser.name)
    await session.commit()
    return Opened(access=Access.local, key=key)


@router.post("/codes", response_model=CodeOut, status_code=201, dependencies=[Depends(require_local)])
async def new_code(now: datetime = Depends(get_now)) -> CodeOut:
    challenge, code, _, expires_at = codes.issue(now)
    logger.info("[pairing_code] challenge=%s expires=%s", challenge, expires_at.isoformat())
    return CodeOut(id=challenge, code=code, expires_in=codes.seconds_left(now))


@router.get("/codes/{challenge}", response_model=CodeLeft, dependencies=[Depends(require_local)])
async def read_code(challenge: int, now: datetime = Depends(get_now)) -> CodeLeft:
    """None once that challenge has been used, replaced or has expired. The typed code alone can be burned by wrong
    guesses; the QR token still works, so the challenge stays open."""
    left = codes.seconds_left(now, challenge)
    return CodeLeft(expires_in=left, code_works=left is not None and codes.code is not None)


@router.get("/phone", response_model=PhoneSetup, dependencies=[Depends(require_local)])
async def phone_setup() -> PhoneSetup:
    hosts = usable_hosts(settings.lan_host_list)
    return PhoneSetup(
        url=f"https://{hosts[0]}:{NETWORK_PORT}" if hosts else None, fingerprint=ca_fingerprint(settings.ca_dir)
    )


@router.get("/phone.svg", dependencies=[Depends(require_local)])
async def phone_qr(now: datetime = Depends(get_now)) -> Response:
    hosts = usable_hosts(settings.lan_host_list)
    if not hosts:
        raise HTTPException(404, "Set LAN_HOSTS first.")
    url = f"https://{hosts[0]}:{NETWORK_PORT}"
    # While a challenge is open the QR code also pairs: its token is in the fragment, which never leaves the phone
    # until the pairing screen posts it.
    if codes.seconds_left(now) is not None:
        url += f"/#pair={codes.token}"
    svg = io.BytesIO()
    segno.make(url, error="m").save(svg, kind="svg", scale=6, border=2)
    return Response(svg.getvalue(), media_type="image/svg+xml")


# Only the laptop hands out the CA. A phone fetching it over the network, before it trusts anything, could not tell
# it from one swapped in on the way; it reaches the phone by AirDrop, Nearby Share or a cable instead, and the
# phone's fingerprint is compared with the laptop's before trust is turned on.
@router.get("/ca.crt", dependencies=[Depends(require_local)])
async def ca_certificate() -> Response:
    return Response(
        ca_der(settings.ca_dir), media_type="application/x-x509-ca-cert",
        headers={"Content-Disposition": 'attachment; filename="garden-game-ca.crt"'},
    )


@router.get("/ca.mobileconfig", dependencies=[Depends(require_local)])
async def ca_mobileconfig() -> Response:
    return Response(
        ca_profile(settings.ca_dir), media_type="application/x-apple-aspen-config",
        headers={"Content-Disposition": 'attachment; filename="garden-game.mobileconfig"'},
    )


async def listed(session: AsyncSession, kind: type[Device], now: datetime) -> list[DeviceOut]:
    return [
        DeviceOut(id=d.id, name=d.name, created_at=d.created_at, last_seen=d.last_seen, expired=expired(d, now))
        for d in await session.scalars(select(kind).order_by(kind.created_at, kind.id))
    ]


async def remove(session: AsyncSession, kind: type[Device], device_id: int) -> None:
    gone = await session.execute(delete(kind).where(kind.id == device_id))
    if gone.rowcount == 0:
        raise HTTPException(404, "Device not found.")
    await session.commit()


@router.get("/devices", response_model=list[DeviceOut], dependencies=[Depends(require_paired)])
async def read_devices(
    session: AsyncSession = Depends(get_session), now: datetime = Depends(get_now)
) -> list[DeviceOut]:
    return await listed(session, PairedDevice, now)


@router.delete("/devices/{device_id}", status_code=204, dependencies=[Depends(require_local)])
async def remove_device(device_id: RowId, session: AsyncSession = Depends(get_session)) -> None:
    await remove(session, PairedDevice, device_id)
    logger.info("[unpair] device=%s", device_id)


@router.get("/browsers", response_model=list[DeviceOut], dependencies=[Depends(require_local)])
async def read_browsers(
    session: AsyncSession = Depends(get_session), now: datetime = Depends(get_now)
) -> list[DeviceOut]:
    return await listed(session, LaptopBrowser, now)


@router.delete("/browsers/{browser_id}", status_code=204, dependencies=[Depends(require_local)])
async def remove_browser(browser_id: RowId, session: AsyncSession = Depends(get_session)) -> None:
    await remove(session, LaptopBrowser, browser_id)
    logger.info("[laptop] removed browser=%s", browser_id)
