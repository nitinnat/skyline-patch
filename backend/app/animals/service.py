import logging
import random
from datetime import date, datetime, timedelta
from typing import Any
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.animals.catalogue import ANIMAL, ANIMALS
from app.animals.models import AdoptedAnimal
from app.animals.owned import owned_animals
from app.clock import garden_today
from app.farm.purchases import spend
from app.farm.service import lock_farm
from app.models import Garden

logger = logging.getLogger(__name__)

# A field mouse slips into the shed on about one night in three, after the seed tin and the larder's jars. It never
# takes anything while a cat keeps watch, and the farm always has its cat, so the most a mouse can be is a sighting:
# there are never more of them however long he is away. A cat on watch catches the mouse it meets three times in five,
# and a second cat only catches some of the ones the first missed.
MOUSE_NIGHTS = 1 / 3
CATCH = 0.6
WEEK = 7


def catch_chance(cats: int) -> float:
    return 1 - (1 - CATCH) ** cats


def night_out(garden_id: int, night: date, cats: int) -> dict[str, Any]:
    """One night at the shed, the same every time it is read: whether a mouse came, and whether a cat caught it. A
    second cat turns some misses into catches and never a catch into a miss."""
    roll = random.Random(f"mice:{garden_id}:{night.isoformat()}")  # noqa: S311  # a repeatable night, not a secret
    mouse = roll.random() < MOUSE_NIGHTS
    return {"night": night, "mouse": mouse, "caught": mouse and roll.random() < catch_chance(cats)}


def mouse_watch(garden_id: int, today: date, cats: int) -> dict[str, Any]:
    nights = [night_out(garden_id, today - timedelta(days=back), cats) for back in range(1, WEEK + 1)]
    return {
        "cats": cats,
        "catch": catch_chance(cats),
        "nights": nights,
        "caught": sum(n["caught"] for n in nights),
        "tonight": night_out(garden_id, today, cats)["mouse"],
    }


async def animals_view(session: AsyncSession, garden: Garden, now: datetime) -> dict[str, Any]:
    counts = await owned_animals(session, garden)
    return {
        "animals": [{**vars(animal), "owned": counts[animal.key]} for animal in ANIMALS],
        "mice": mouse_watch(garden.id, garden_today(garden.timezone, now), counts["cat"]),
    }


async def adopt(session: AsyncSession, garden: Garden, species: str, request_id: UUID, now: datetime) -> dict[str, Any]:
    """Adoptions queue on the garden row, so two at once both see the cap. A request sent again finds its own
    adoption and pays nothing."""
    animal = ANIMAL.get(species)
    if animal is None:
        raise HTTPException(404, "No such animal.")
    await lock_farm(session, garden)
    repeat = await session.scalar(
        select(AdoptedAnimal.id).where(AdoptedAnimal.garden_id == garden.id, AdoptedAnimal.request_id == request_id)
    )
    if repeat is None:
        if (await owned_animals(session, garden))[animal.key] >= animal.cap:
            raise HTTPException(409, animal.plenty)
        coins = await spend(session, garden, animal.price, animal.level)
        session.add(
            AdoptedAnimal(
                garden_id=garden.id, species=animal.key, adopted_on=garden_today(garden.timezone, now), request_id=request_id
            )
        )
        await session.flush()
        logger.info("[adopt] garden=%s species=%s price=%s coins=%s", garden.id, animal.key, animal.price, coins)
    else:
        logger.info("[adopt] garden=%s species=%s request=%s repeat_of=%s", garden.id, animal.key, request_id, repeat)
    return await animals_view(session, garden, now)
