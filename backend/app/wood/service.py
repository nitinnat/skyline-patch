import logging
from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.farm.catalogue import MADE_BY_KEY
from app.farm.purchases import own_once
from app.farm.service import lock_farm
from app.models import Garden, OwnedDecoration
from app.wood.models import GaleWood
from app.wood.view import bundles, lying, wood_view

logger = logging.getLogger(__name__)


async def gather_wood(session: AsyncSession, garden: Garden, now: datetime) -> dict[str, Any]:
    """Takes the sticks of every gale still lying into the shed, a bundle a gale. Nothing pays and nothing is cared for."""
    today = garden_today(garden.timezone, now)
    gales = await lying(session, garden, today)
    if not gales:
        raise HTTPException(409, "No fallen wood is lying under the trees.")
    taken = await session.scalars(
        insert(GaleWood)
        .values([{"garden_id": garden.id, "fell_on": day, "gathered_on": today} for day in gales])
        .on_conflict_do_nothing()
        .returning(GaleWood.fell_on)
    )
    gathered = len(taken.all())
    view = await wood_view(session, garden, today)
    logger.info("[gather_wood] garden=%s gales=%s gathered=%s bundles=%s", garden.id, len(gales), gathered, view["bundles"])
    return {**view, "gathered": gathered}


async def make_piece(session: AsyncSession, garden: Garden, key: str, request_id: UUID, now: datetime) -> dict[str, Any]:
    """Makes `key` from gathered bundles into the shed, to place like any piece. Makings queue on the garden row, and a
    request sent again answers with the piece it made the first time."""
    piece = MADE_BY_KEY[key]
    await lock_farm(session, garden)
    decoration, repeat = await own_once(session, OwnedDecoration, garden, piece.key, request_id)
    left = await bundles(session, garden)
    if repeat is None and left < 0:
        raise HTTPException(409, f"{piece.name} takes {piece.bundles} bundles of sticks.")
    logger.info(
        "[make_piece] garden=%s piece=%s decoration=%s repeat=%s bundles=%s",
        garden.id, piece.key, decoration.id, repeat is not None, left,
    )
    return {"decoration": decoration, "wood": await wood_view(session, garden, garden_today(garden.timezone, now))}
