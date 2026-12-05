import io
import logging
import secrets
from datetime import datetime
from typing import Annotated

import segno
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.deps import get_now, get_session
from app.local_tls import ca_der, ca_fingerprint, ca_profile
from app.models import PairedDevice
from app.pairing.access import COOKIE, DEVICE_LIFETIME, Access, codes, device_name, require_local, token_hash

NETWORK_PORT = 5181

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/pairing")


class AccessOut(BaseModel):
    access: Access


class CodeIn(BaseModel):
    code: Annotated[str, StringConstraints(pattern=r"^[0-9]{6}$")]


class CodeOut(BaseModel):
    """Seconds left rather than a time, so a device whose clock differs from the server's counts down right."""

    code: str
    expires_in: int


class CodeLeft(BaseModel):
    expires_in: int | None


class PhoneSetup(BaseModel):
    url: str | None
    fingerprint: str


class DeviceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    created_at: datetime
    last_seen: datetime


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
    if not codes.redeem(body.code, now):
        logger.info("[pair] refused wrong_guesses=%s", codes.wrong)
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
    code, expires_at = codes.issue(now)
    logger.info("[pairing_code] expires=%s", expires_at.isoformat())
    return CodeOut(code=code, expires_in=codes.seconds_left(now))


@router.get("/codes", response_model=CodeLeft, dependencies=[Depends(require_local)])
async def read_code(now: datetime = Depends(get_now)) -> CodeLeft:
    """None once the code has been used, burned by wrong guesses or has expired."""
    return CodeLeft(expires_in=codes.seconds_left(now))


@router.get("/phone", response_model=PhoneSetup, dependencies=[Depends(require_local)])
async def phone_setup() -> PhoneSetup:
    hosts = settings.lan_host_list
    return PhoneSetup(
        url=f"https://{hosts[0]}:{NETWORK_PORT}" if hosts else None, fingerprint=ca_fingerprint(settings.tls_dir)
    )


@router.get("/phone.svg", dependencies=[Depends(require_local)])
async def phone_qr() -> Response:
    hosts = settings.lan_host_list
    if not hosts:
        raise HTTPException(404, "Set LAN_HOSTS first.")
    svg = io.BytesIO()
    segno.make(f"https://{hosts[0]}:{NETWORK_PORT}", error="m").save(svg, kind="svg", scale=6, border=2)
    return Response(svg.getvalue(), media_type="image/svg+xml")


@router.get("/ca.crt")
async def ca_certificate() -> Response:
    """Public by nature: a phone fetches it before it can trust this server."""
    return Response(
        ca_der(settings.tls_dir), media_type="application/x-x509-ca-cert",
        headers={"Content-Disposition": 'attachment; filename="garden-game-ca.crt"'},
    )


@router.get("/ca.mobileconfig")
async def ca_mobileconfig() -> Response:
    return Response(
        ca_profile(settings.tls_dir), media_type="application/x-apple-aspen-config",
        headers={"Content-Disposition": 'attachment; filename="garden-game.mobileconfig"'},
    )


@router.get("/devices", response_model=list[DeviceOut], dependencies=[Depends(require_local)])
async def read_devices(session: AsyncSession = Depends(get_session)) -> list[PairedDevice]:
    return list(await session.scalars(select(PairedDevice).order_by(PairedDevice.created_at, PairedDevice.id)))


@router.delete("/devices/{device_id}", status_code=204, dependencies=[Depends(require_local)])
async def remove_device(device_id: int, session: AsyncSession = Depends(get_session)) -> None:
    removed = await session.execute(delete(PairedDevice).where(PairedDevice.id == device_id))
    if removed.rowcount == 0:
        raise HTTPException(404, "Device not found.")
    await session.commit()
    logger.info("[unpair] device=%s", device_id)
