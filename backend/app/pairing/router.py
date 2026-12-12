import io
import logging
import secrets
from datetime import datetime
from typing import Annotated, Self

import segno
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, StringConstraints, model_validator
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.deps import get_now, get_session
from app.ids import RowId
from app.local_tls import ca_der, ca_fingerprint, ca_profile, usable_hosts
from app.models import PairedDevice
from app.pairing.access import (
    COOKIE, DEVICE_LIFETIME, Access, codes, device_name, expired, require_local, require_paired, token_hash,
)

NETWORK_PORT = 5181

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/pairing")


class AccessOut(BaseModel):
    access: Access


class CodeIn(BaseModel):
    code: Annotated[str, StringConstraints(pattern=r"^[0-9]{6}$")] | None = None
    token: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{43}$")] | None = None

    @model_validator(mode="after")
    def one_secret(self) -> Self:
        if (self.code is None) == (self.token is None):
            raise ValueError("Give the code or the QR token.")
        return self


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


@router.get("", response_model=AccessOut)
async def read_access(request: Request) -> AccessOut:
    return AccessOut(access=request.state.access)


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
    token = secrets.token_urlsafe(32)
    device = PairedDevice(
        token_hash=token_hash(token), name=device_name(request.headers.get("user-agent", "")),
        created_at=now, last_seen=now,
    )
    session.add(device)
    await session.commit()
    response.set_cookie(
        COOKIE, token, max_age=int(DEVICE_LIFETIME.total_seconds()), httponly=True, samesite="strict", secure=True
    )
    logger.info("[pair] device=%s name=%s", device.id, device.name)
    return AccessOut(access=Access.paired)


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


@router.get("/devices", response_model=list[DeviceOut], dependencies=[Depends(require_paired)])
async def read_devices(
    session: AsyncSession = Depends(get_session), now: datetime = Depends(get_now)
) -> list[DeviceOut]:
    return [
        DeviceOut(id=d.id, name=d.name, created_at=d.created_at, last_seen=d.last_seen, expired=expired(d, now))
        for d in await session.scalars(select(PairedDevice).order_by(PairedDevice.created_at, PairedDevice.id))
    ]


@router.delete("/devices/{device_id}", status_code=204, dependencies=[Depends(require_local)])
async def remove_device(device_id: RowId, session: AsyncSession = Depends(get_session)) -> None:
    removed = await session.execute(delete(PairedDevice).where(PairedDevice.id == device_id))
    if removed.rowcount == 0:
        raise HTTPException(404, "Device not found.")
    await session.commit()
    logger.info("[unpair] device=%s", device_id)
