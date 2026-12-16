import logging
from collections import defaultdict
from datetime import date, timedelta
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import CareProfile, Garden, Plant
from app.season import season_key
from app.workshop.models import Bunch, Pressing
from app.workshop.rack_models import DriedPiece, Drying
from app.workshop.service import bunch_out

logger = logging.getLogger(__name__)

MISSOURI = "https://extension.missouri.edu/publications/g6540"
NEBRASKA = "https://lancaster.unl.edu/guide-drying-flowers"
RHS = "https://www.rhs.org.uk/garden-inspiration/floristry/how-to-dry-flowers-and-foliage"

# University of Missouri Extension, "Drying Flowers and Foliage for Arrangements" (G6540): hung upside down, "Allow to
# hang until thoroughly dried, which normally takes two to three weeks." The rack takes the long end.
DRY_DAYS = 21
DRY_SOURCE = MISSOURI

# The catalogue's plants that the page beside each lists as drying well hung, by the flowers gathered in bloom. Plants
# those pages dry only as seed heads or pods (poppy, love-in-a-mist, honesty) are left out: the farm gathers them in
# flower. Missouri's Table 1, "Plant materials suitable for air drying"; Nebraska's "plants suitable for hang drying";
# the RHS's air-drying list.
DRIES = {
    "babys-breath": MISSOURI,
    "cornflower": MISSOURI,
    "cockscomb": MISSOURI,
    "gomphrena": MISSOURI,
    "larkspur": MISSOURI,
    "salvia": MISSOURI,
    "blue-salvia": MISSOURI,
    "statice": MISSOURI,
    "strawflower": MISSOURI,
    "yarrow": MISSOURI,
    "celosia": NEBRASKA,
    "lavender": NEBRASKA,
    "hydrangea": NEBRASKA,
    "oregano": NEBRASKA,
    "greek-oregano": NEBRASKA,
    "golden-oregano": NEBRASKA,
    "bee-balm": NEBRASKA,
    "coral-bells": NEBRASKA,
    "chrysanthemum": NEBRASKA,
    "button-chrysanthemum": NEBRASKA,
    "spider-chrysanthemum": NEBRASKA,
    "daisy-chrysanthemum": NEBRASKA,
    "indian-chrysanthemum": NEBRASKA,
    "ornamental-allium": NEBRASKA,
    "love-lies-bleeding": NEBRASKA,
    "sunflower": RHS,
    "dwarf-sunflower": RHS,
}
# Nebraska's hang-drying list names wildflowers too, so a sown meadow's bunch dries.
MEADOW_DRIES = NEBRASKA


async def drying_bunches(session: AsyncSession, garden: Garden) -> list[int]:
    """The bunches in the basket, neither pressed nor hung, that dry well hung: a meadow's, or a plant's on the list."""
    rows = await session.execute(
        select(Bunch.id, CareProfile.catalogue_key)
        .outerjoin(Plant, Plant.id == Bunch.plant_id)
        .outerjoin(CareProfile, CareProfile.id == Plant.care_profile_id)
        .outerjoin(Pressing, Pressing.bunch_id == Bunch.id)
        .outerjoin(Drying, Drying.bunch_id == Bunch.id)
        .where(Bunch.garden_id == garden.id, Pressing.id.is_(None), Drying.id.is_(None))
        .where((Bunch.source_kind == "plot") | CareProfile.catalogue_key.in_(DRIES))
        .order_by(Bunch.gathered_on, Bunch.id)
    )
    return [bunch for bunch, _ in rows]


def drying_out(drying: Drying, bunch: dict[str, Any], today: date) -> dict[str, Any]:
    return {"id": drying.id, "bunch": bunch, "hung_on": drying.hung_on, "ready_on": drying.ready_on,
            "days_left": max(0, (drying.ready_on - today).days), "ready": today >= drying.ready_on}


def piece_out(piece: DriedPiece, flowers: list[str]) -> dict[str, Any]:
    return {"id": piece.id, "kind": piece.kind, "season": piece.season, "made_on": piece.made_on, "flowers": flowers}


async def rack_view(session: AsyncSession, garden: Garden, today: date) -> dict[str, Any]:
    rows = (await session.execute(
        select(Drying, Bunch).join(Bunch, Bunch.id == Drying.bunch_id).where(Drying.garden_id == garden.id)
        .order_by(Drying.id)
    )).all()
    ids = {bunch.plant_id for _, bunch in rows if bunch.plant_id is not None}
    plants = {
        plant.id: plant
        for plant in await session.scalars(select(Plant).where(Plant.id.in_(ids)).options(selectinload(Plant.care_profile)))
    }
    flowers: dict[int, list[str]] = defaultdict(list)
    for drying, bunch in rows:
        if drying.piece_id is not None:
            flowers[drying.piece_id].append(bunch.name)
    pieces = (await session.scalars(
        select(DriedPiece).where(DriedPiece.garden_id == garden.id).order_by(DriedPiece.id)
    )).all()
    season = season_key(today, garden.latitude)
    wreath = next((piece for piece in pieces if piece.kind == "wreath" and piece.season == season), None)
    return {
        "dries": await drying_bunches(session, garden),
        "dryings": [
            drying_out(drying, bunch_out(bunch, plants.get(bunch.plant_id)), today)
            for drying, bunch in rows if drying.piece_id is None
        ],
        "pieces": [piece_out(piece, flowers[piece.id]) for piece in pieces],
        "wreath": wreath and piece_out(wreath, flowers[wreath.id]),
        "season": season,
        "dry_days": DRY_DAYS,
        "source": DRY_SOURCE,
    }


async def rack_on_farm(session: AsyncSession, garden: Garden, today: date) -> dict[str, Any]:
    """What the farm shows of the rack: whether this season's wreath hangs on the cottage door, and how many bunches
    hang in the shed, drying or tied as hanging bunches."""
    wreath = await session.scalar(
        select(DriedPiece.id).where(DriedPiece.garden_id == garden.id, DriedPiece.kind == "wreath",
                                    DriedPiece.season == season_key(today, garden.latitude))
    )
    hung = await session.scalar(
        select(func.count(Drying.id)).outerjoin(DriedPiece, DriedPiece.id == Drying.piece_id)
        .where(Drying.garden_id == garden.id)
        .where(Drying.piece_id.is_(None) | (DriedPiece.kind == "bunch"))
    )
    return {"door_wreath": wreath is not None, "hung_bunches": hung}


async def hang(session: AsyncSession, garden: Garden, bunch_id: int, today: date) -> dict[str, Any]:
    bunch = await session.scalar(select(Bunch).where(Bunch.id == bunch_id, Bunch.garden_id == garden.id))
    if bunch is None:
        raise HTTPException(404, "No such bunch.")
    if bunch.id not in await drying_bunches(session, garden):
        raise HTTPException(409, "That bunch is pressed, hung already, or does not dry well hung.")
    drying_id = await session.scalar(
        insert(Drying)
        .values(garden_id=garden.id, bunch_id=bunch.id, hung_on=today, ready_on=today + timedelta(days=DRY_DAYS))
        .on_conflict_do_nothing()
        .returning(Drying.id)
    )
    if drying_id is None:
        raise HTTPException(409, "That bunch is on the rack already.")
    drying = await session.get_one(Drying, drying_id)
    plant = await session.scalar(
        select(Plant).where(Plant.id == bunch.plant_id).options(selectinload(Plant.care_profile))
    ) if bunch.plant_id else None
    logger.info("[hang] garden=%s bunch=%s ready_on=%s", garden.id, bunch.id, drying.ready_on)
    return drying_out(drying, bunch_out(bunch, plant), today)


async def make(session: AsyncSession, garden: Garden, kind: str, drying_ids: list[int], today: date) -> dict[str, Any]:
    rows = (await session.execute(
        select(Drying, Bunch.name).join(Bunch, Bunch.id == Drying.bunch_id)
        .where(Drying.id.in_(drying_ids), Drying.garden_id == garden.id)
        .order_by(Drying.id)
        .with_for_update(of=Drying)
    )).all()
    if len(rows) != len(set(drying_ids)):
        raise HTTPException(404, "No such bunch on the rack.")
    if any(drying.piece_id is not None or today < drying.ready_on for drying, _ in rows):
        raise HTTPException(409, "Those bunches are not all dry and free.")
    season = season_key(today, garden.latitude)
    piece_id = await session.scalar(
        insert(DriedPiece)
        .values(garden_id=garden.id, kind=kind, season=season, made_on=today)
        .on_conflict_do_nothing(index_elements=["garden_id", "season"], index_where=DriedPiece.kind == "wreath")
        .returning(DriedPiece.id)
    )
    if piece_id is None:
        raise HTTPException(409, "This season's wreath is on the door already.")
    await session.execute(update(Drying).where(Drying.id.in_(drying_ids)).values(piece_id=piece_id))
    logger.info("[make] garden=%s kind=%s season=%s dryings=%s", garden.id, kind, season, sorted(drying_ids))
    return piece_out(await session.get_one(DriedPiece, piece_id), [name for _, name in rows])
