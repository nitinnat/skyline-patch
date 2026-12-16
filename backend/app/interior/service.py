import logging
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.farm.purchases import own_once, spend
from app.farm.service import lock_farm
from app.interior.catalogue import PIECES, SOLD, Piece
from app.interior.grids import GRIDS, Grid
from app.interior.models import OwnedFurniture
from app.models import Garden

logger = logging.getLogger(__name__)


def taken_by(piece: Piece, x: int, y: int, turns: int) -> set[tuple[int, ...]]:
    """What a piece uses up: floor tiles for furniture and rugs (which lie under furniture, so each has its own
    layer), and one slot for a picture or curtains."""
    if piece.spot in ("wall", "window"):
        return {(x, y, turns)}
    return set(piece.tiles(x, y, turns))


def fits(grid: Grid, piece: Piece, x: int, y: int, turns: int, others: list[tuple[Piece, int, int, int]]) -> bool:
    room = {"floor": grid.floor, "rug": grid.floor, "wall": grid.walls, "window": grid.windows}[piece.spot]
    used = set().union(*(taken_by(other, *at) for other, *at in others if other.spot == piece.spot))
    wanted = taken_by(piece, x, y, turns)
    return wanted <= room and not wanted & used


async def buy_piece(session: AsyncSession, garden: Garden, key: str, request_id: UUID) -> dict:
    piece = SOLD.get(key)
    if piece is None:
        raise HTTPException(404, "Piece not found.")
    furniture, coins = await own_once(session, OwnedFurniture, garden, piece.key, request_id)
    if coins is not None:
        logger.info(
            "[buy_piece] garden=%s piece=%s request=%s repeat_of=%s", garden.id, piece.key, request_id, furniture.id
        )
        return {"coins": coins, "furniture": furniture}
    coins = await spend(session, garden, piece.price, piece.level)
    logger.info(
        "[buy_piece] garden=%s piece=%s price=%s coins=%s furniture=%s", garden.id, piece.key, piece.price, coins, furniture.id
    )
    return {"coins": coins, "furniture": furniture}


async def get_furniture(session: AsyncSession, garden: Garden, furniture_id: int) -> OwnedFurniture:
    await lock_farm(session, garden)
    furniture = await session.scalar(
        select(OwnedFurniture)
        .where(OwnedFurniture.id == furniture_id, OwnedFurniture.garden_id == garden.id)
        .execution_options(populate_existing=True)
    )
    if furniture is None:
        raise HTTPException(404, "Piece not found.")
    return furniture


async def place_piece(
    session: AsyncSession, garden: Garden, furniture_id: int, interior: str, x: int, y: int, turns: int
) -> OwnedFurniture:
    furniture = await get_furniture(session, garden, furniture_id)
    others = await session.execute(
        select(OwnedFurniture.item_key, OwnedFurniture.x, OwnedFurniture.y, OwnedFurniture.turns).where(
            OwnedFurniture.garden_id == garden.id,
            OwnedFurniture.id != furniture.id,
            OwnedFurniture.interior == interior,
        )
    )
    placed = [(PIECES[other.item_key], other.x, other.y, other.turns) for other in others]
    if not fits(GRIDS[interior], PIECES[furniture.item_key], x, y, turns, placed):
        raise HTTPException(409, "That spot is taken.")
    furniture.interior, furniture.x, furniture.y, furniture.turns = interior, x, y, turns
    logger.info(
        "[place_piece] garden=%s furniture=%s piece=%s interior=%s x=%s y=%s turns=%s",
        garden.id, furniture.id, furniture.item_key, interior, x, y, turns,
    )
    return furniture


async def store_piece(session: AsyncSession, garden: Garden, furniture_id: int) -> OwnedFurniture:
    furniture = await get_furniture(session, garden, furniture_id)
    furniture.interior = furniture.x = furniture.y = None
    logger.info("[store_piece] garden=%s furniture=%s piece=%s", garden.id, furniture.id, furniture.item_key)
    return furniture
