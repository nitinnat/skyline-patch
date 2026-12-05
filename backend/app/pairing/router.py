import logging
import secrets
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import get_now, get_session
from app.models import PairedDevice
from app.pairing.access import (
    COOKIE,
    COOKIE_MAX_AGE,
    Access,
    access_of,
    codes,
    device_name,
    require_local,
    token_hash,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/pairing")


class AccessOut(BaseModel):
    access: Access


class CodeIn(BaseModel):
    code: Annotated[str, StringConstraints(pattern=r"^\d{6}$")]


class CodeOut(BaseModel):
    """Seconds left rather than a time, so a device whose clock differs from the server's counts down right."""

    code: str
    expires_in: int


class DeviceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    created_at: datetime
    last_seen: datetime


@router.get("", response_model=AccessOut)
async def read_access(request: Request, session: AsyncSession = Depends(get_session)) -> AccessOut:
    return AccessOut(access=await access_of(request, session))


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
    response.set_cookie(COOKIE, token, max_age=COOKIE_MAX_AGE, httponly=True, samesite="strict")
    logger.info("[pair] device=%s name=%s", device.id, device.name)
    return AccessOut(access=Access.paired)


@router.post("/codes", response_model=CodeOut, status_code=201, dependencies=[Depends(require_local)])
async def new_code(now: datetime = Depends(get_now)) -> CodeOut:
    code, expires_at = codes.issue(now)
    logger.info("[pairing_code] expires=%s", expires_at.isoformat())
    return CodeOut(code=code, expires_in=round((expires_at - now).total_seconds()))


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
