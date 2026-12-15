import hashlib
import json
import logging
from datetime import datetime
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import AfterValidator, BaseModel, StringConstraints
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.deps import get_http, get_now, get_session
from app.models import PairedDevice
from app.pairing.access import COOKIE, Access, paired_device
from app.push.models import PushSubscription
from app.push.send import Sent, push_host, send, subscriber_key
from app.push.vapid import public_key, vapid_key

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/push")

# A paired device is one browser, so its newest subscription replaces the last. The laptop needs no pairing and may
# be opened in a few browsers.
KEPT_PAIRED, KEPT_LAPTOP = 1, 4
UNPAIRED = "Pair this device first."
ELSEWHERE = "This browser is already set up for notifications on another device."
NOT_CONFIRMED = "The notification service did not take the first note, so notifications are still off. Try again."
CONFIRMATION = json.dumps({
    "title": "Notifications are on", "body": "The game will tell you here on frost and gale nights.",
    "tag": "notifications-on",
}).encode()


def known_service(endpoint: str) -> str:
    if push_host(endpoint) is None:
        raise ValueError("not a known notification service")
    return endpoint


def p256_point(key: str) -> str:
    subscriber_key(key)
    return key


Endpoint = Annotated[str, StringConstraints(max_length=2048)]


class Keys(BaseModel):
    p256dh: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{87}$"), AfterValidator(p256_point)]
    auth: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{22}$")]


class SubscriptionIn(BaseModel):
    endpoint: Annotated[Endpoint, AfterValidator(known_service)]
    keys: Keys


class EndpointIn(BaseModel):
    endpoint: Endpoint


class PushOut(BaseModel):
    """`subscribed` holds the SHA-256 of each endpoint this device has stored, so a browser can tell whether its own
    is among them without the server handing endpoints back. `refused` holds those whose push service refused the
    last note."""

    public_key: str
    subscribed: list[str]
    refused: list[str]


async def asking_device(
    request: Request, session: AsyncSession = Depends(get_session), now: datetime = Depends(get_now)
) -> int | None:
    """The paired device that is asking; None is the laptop."""
    if request.state.access is Access.local:
        return None
    device = await paired_device(session, PairedDevice, request.cookies.get(COOKIE, ""), now)
    if device is None:
        raise HTTPException(401, UNPAIRED)
    return device.id


def owned_by(device_id: int | None):
    return PushSubscription.device_id.is_(None) if device_id is None else PushSubscription.device_id == device_id


@router.get("", response_model=PushOut)
async def read_push(
    device_id: int | None = Depends(asking_device), session: AsyncSession = Depends(get_session)
) -> PushOut:
    stored = (
        await session.execute(select(PushSubscription.endpoint, PushSubscription.refused_at).where(owned_by(device_id)))
    ).all()
    digests = [(hashlib.sha256(endpoint.encode()).hexdigest(), refused_at) for endpoint, refused_at in stored]
    return PushOut(
        public_key=public_key(vapid_key(settings.ca_dir)),
        subscribed=[digest for digest, _ in digests],
        refused=[digest for digest, refused_at in digests if refused_at is not None],
    )


@router.put("/subscription", status_code=204)
async def subscribe(
    body: SubscriptionIn,
    device_id: int | None = Depends(asking_device),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
    http: httpx.AsyncClient = Depends(get_http),
) -> None:
    """Stores this browser, then sends it one note to say so. A push service that does not take that note would
    not take a frost night's either, so the browser is forgotten again and the answer is 502, while the owner is
    still looking at the switch."""
    fresh = {"p256dh": body.keys.p256dh, "auth": body.keys.auth, "created_at": now, "refused_at": None}
    try:
        # An endpoint another device stored stays that device's: the update's condition leaves it alone.
        stored = await session.scalar(
            insert(PushSubscription)
            .values(device_id=device_id, endpoint=body.endpoint, **fresh)
            .on_conflict_do_update(
                index_elements=[PushSubscription.endpoint], set_=fresh,
                where=PushSubscription.device_id.is_not_distinct_from(device_id),
            )
            .returning(PushSubscription)
        )
    except IntegrityError:
        # The laptop removed the device after it was let in.
        raise HTTPException(401, UNPAIRED) from None
    if stored is None:
        raise HTTPException(409, ELSEWHERE)
    newest = (
        select(PushSubscription.id).where(owned_by(device_id))
        .order_by(PushSubscription.created_at.desc(), PushSubscription.id.desc())
        .limit(KEPT_LAPTOP if device_id is None else KEPT_PAIRED)
    )
    await session.execute(delete(PushSubscription).where(owned_by(device_id), PushSubscription.id.not_in(newest)))
    await session.commit()
    sent = await send(
        http, vapid_key(settings.ca_dir), stored, CONFIRMATION, "notifications-on", now, settings.push_contact
    )
    logger.info("[push_subscribe] device=%s host=%s confirmation=%s", device_id, push_host(body.endpoint), sent.value)
    if sent is not Sent.delivered:
        await session.execute(delete(PushSubscription).where(PushSubscription.id == stored.id))
        await session.commit()
        raise HTTPException(502, NOT_CONFIRMED)


@router.delete("/subscription", status_code=204)
async def unsubscribe(
    body: EndpointIn, device_id: int | None = Depends(asking_device), session: AsyncSession = Depends(get_session)
) -> None:
    removed = await session.execute(
        delete(PushSubscription).where(PushSubscription.endpoint == body.endpoint, owned_by(device_id))
    )
    await session.commit()
    logger.info("[push_unsubscribe] device=%s removed=%s", device_id, removed.rowcount)
