import logging

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.farm.service import lock_farm
from app.interior.catalogue import PIECES, Piece
from app.interior.grids import GRIDS, Grid
from app.interior.models import OwnedFurniture
from app.models import Garden
from app.quests.economy import level_progress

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


async def buy_piece(session: AsyncSession, garden: Garden, key: str) -> dict:
    piece = PIECES.get(key)
    if piece is None:
        raise HTTPException(404, "Piece not found.")
    if level_progress(garden.xp)[0] < piece.level:
        raise HTTPException(409, f"Unlocks at level {piece.level}.")
    coins = await session.scalar(
        update(Garden)
        .where(Garden.id == garden.id, Garden.coins >= piece.price)
        .values(coins=Garden.coins - piece.price)
        .returning(Garden.coins)
        .execution_options(synchronize_session=False)
    )
    if coins is None:
        raise HTTPException(409, "Not enough coins.")
    furniture = OwnedFurniture(garden_id=garden.id, item_key=piece.key)
    session.add(furniture)
    await session.flush()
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
