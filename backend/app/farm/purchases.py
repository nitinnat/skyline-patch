from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.interior.models import OwnedFurniture
from app.models import Garden, OwnedDecoration
from app.quests.economy import level_progress


async def spend(session: AsyncSession, garden: Garden, price: int, level: int = 0) -> int:
    """The only place coins go down. The balance is checked and lowered in one statement, so it never goes negative.
    Returns what is left."""
    if level_progress(garden.xp)[0] < level:
        raise HTTPException(409, f"Unlocks at level {level}.")
    coins = await session.scalar(
        update(Garden)
        .where(Garden.id == garden.id, Garden.coins >= price)
        .values(coins=Garden.coins - price)
        .returning(Garden.coins)
        .execution_options(synchronize_session=False)
    )
    if coins is None:
        raise HTTPException(409, "Not enough coins.")
    return coins


async def own_once[Owned: (OwnedDecoration, OwnedFurniture)](
    session: AsyncSession, owned: type[Owned], garden: Garden, item_key: str, request_id: UUID
) -> tuple[Owned, int | None]:
    """The row one buy owns, inserted before it is paid for, with the balance when an earlier delivery of the same
    request already bought it. The unique index makes a second delivery wait here until the first commits or rolls
    back, so one request pays once however often it arrives."""
    row = await session.scalar(
        insert(owned)
        .values(garden_id=garden.id, item_key=item_key, request_id=request_id)
        .on_conflict_do_nothing(index_elements=["garden_id", "request_id"])
        .returning(owned)
    )
    if row is not None:
        return row, None
    row = await session.scalar(select(owned).where(owned.garden_id == garden.id, owned.request_id == request_id))
    return row, await session.scalar(select(Garden.coins).where(Garden.id == garden.id))
