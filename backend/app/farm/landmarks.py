import logging
from uuid import UUID, uuid5

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.farm.catalogue import LANDMARK_FOR, PAVILION
from app.farm.purchases import own_once
from app.models import Garden, OwnedDecoration

logger = logging.getLogger(__name__)

LANDMARK_REQUESTS = UUID("6f1d2c0e-5a57-4f0b-9d3c-1b5c8e2a7d41")


async def grant_landmark(session: AsyncSession, garden: Garden, project_key: str) -> OwnedDecoration:
    """Puts a claimed project's landmark in the shed. Its request id is fixed by the landmark, so the garden owns each
    one once however often its project is claimed."""
    landmark = LANDMARK_FOR[project_key]
    decoration, repeat = await own_once(
        session, OwnedDecoration, garden, landmark.key, uuid5(LANDMARK_REQUESTS, landmark.key)
    )
    logger.info(
        "[grant_landmark] garden=%s project=%s landmark=%s decoration=%s repeat=%s",
        garden.id, project_key, landmark.key, decoration.id, repeat is not None,
    )
    return decoration


async def raise_pavilion(session: AsyncSession, garden: Garden, stage: int) -> bool:
    """Builds the Garden Year's pavilion up to `stage`, in the shed the first time and in place after that, so it keeps
    the spot it was set out on. Whether it rose."""
    keys = [piece.key for piece in PAVILION]
    pavilion = await session.scalar(
        select(OwnedDecoration).where(OwnedDecoration.garden_id == garden.id, OwnedDecoration.item_key.in_(keys))
    )
    built = -1 if pavilion is None else keys.index(pavilion.item_key)
    if pavilion is None:
        pavilion, _ = await own_once(session, OwnedDecoration, garden, keys[0], uuid5(LANDMARK_REQUESTS, "pavilion"))
    raised = built < stage - 1
    if raised:
        pavilion.item_key = keys[stage - 1]
    logger.info("[raise_pavilion] garden=%s decoration=%s stage=%s raised=%s", garden.id, pavilion.id, stage, raised)
    return raised
