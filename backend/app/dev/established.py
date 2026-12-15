import math
from datetime import date, datetime, time, timedelta
from io import BytesIO
from uuid import uuid4
from zoneinfo import ZoneInfo

from PIL import Image, ImageDraw
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.beds.models import BedPlanting
from app.beds.service import bed_crop, claim_squares
from app.config import settings
from app.farm.catalogue import HOME, LAYERS, MATERIALS
from app.farm.layout import FarmLayout, can_landscape
from app.farm.service import (
    buy_item,
    buy_land,
    decoration_tiles,
    fits,
    landscape,
    landscape_plants,
    load_layout,
    place_decoration,
    sized_items,
    upgrade_home,
)
from app.garden.footprints import Footprint
from app.greenhouse.schemas import SowIn
from app.greenhouse.service import add_tray, build_greenhouse, mark_sprouted, sow
from app.interior.catalogue import PIECES
from app.interior.grids import GRIDS
from app.interior.service import buy_piece, place_piece
from app.interior.service import fits as fits_indoors
from app.models import Area, AreaKind, Garden, LandscapeTile, LogAction, OwnedDecoration, Plant, Pot, Stage
from app.profiles.service import get_or_create_profile
from app.quests.actions import add_log, add_pot_note, add_pot_photo
from app.quests.economy import level_need

LEVEL = 20
COINS = 1800
WEEKS = 6
LAND = "east_meadow"
DECORATIONS = ("bench", "lantern", "bird_bath", "garden_table")
BED = "veg_bed_4x8"
BED_CROPS = (("lettuce", 0, 0), ("carrot", 2, 0), ("kale", 4, 0))
TRAY_CROP = "tomato"
FURNITURE = ("armchair", "side_table", "floor_lamp", "bookshelf", "braided_rug", "landscape", "linen_curtains")
LANDSCAPING = (("hedge", 3), ("edging", 3), ("gravel_path", 4), ("mulch", 3), ("box_shrub", 1), ("flowering_shrub", 1))
GREW = {"Tomato": Stage.blooming}
PICKS = {"Tomato": (4, 6), "Basil": (None,)}
NOTES = {"Rosemary": "New growth at the tips.", "Fern": "Fronds browning at the edges; moved it back from the rail."}
PHOTOS = ("Tomato", "Rosemary", "Mint")
SHELTERED = ("Aloe", "Basil")


def xp_for(level: int) -> int:
    return sum(level_need(step) for step in range(1, level))


def drawn_photo(seed: int) -> bytes:
    """A plant in a pot on a ledge, its leaves fanned differently for each `seed`."""
    image = Image.new("RGB", (640, 480), (196, 222, 236))
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 330, 640, 480), fill=(150, 120, 92))
    draw.polygon([(230, 300), (410, 300), (385, 440), (255, 440)], fill=(184, 98, 62))
    for leaf in range(36):
        turn = math.pi * (leaf / 35) + seed
        reach = 60 + (leaf * 37 + seed * 11) % 110
        x, y, r = 320 + reach * math.cos(turn), 290 - reach * abs(math.sin(turn)), 14 + (leaf * 7 + seed) % 18
        shade = (leaf * 13 + seed * 29) % 50
        draw.ellipse((x - r, y - r / 2, x + r, y + r / 2), fill=(52 + shade // 2, 120 + shade, 58))
    out = BytesIO()
    image.save(out, "JPEG", quality=85)
    return out.getvalue()


def near_door(layout: FarmLayout) -> list[tuple[int, int]]:
    """Every tile at least three steps from the cottage door, nearest first, so what is laid out shows from the yard
    and never stands in the doorway."""
    dx, dy = layout.cottage.door
    spots = [(x, y) for y in range(layout.height) for x in range(layout.width) if abs(x - dx) + abs(y - dy) >= 3]
    return sorted(spots, key=lambda spot: (abs(spot[0] - dx) + abs(spot[1] - dy), spot))


async def place_near_cottage(session: AsyncSession, garden: Garden, decoration: OwnedDecoration) -> None:
    layout = await load_layout(session, garden)
    taken = await decoration_tiles(session, garden, decoration.id) | await landscape_plants(session, garden)
    item = (await sized_items(session, garden))[decoration.id]
    x, y = next(spot for spot in near_door(layout) if fits(layout, item, *spot, 0, taken))
    await place_decoration(session, garden, decoration.id, x, y, 0)


async def lay_near_cottage(session: AsyncSession, garden: Garden, kind: str, run: int) -> None:
    layout = await load_layout(session, garden)
    taken = await decoration_tiles(session, garden)
    laid = {
        tuple(tile)
        for tile in await session.execute(
            select(LandscapeTile.x, LandscapeTile.y, LandscapeTile.layer).where(LandscapeTile.garden_id == garden.id)
        )
    }
    layer = LAYERS[MATERIALS[kind].layer][0]
    for x, y in near_door(layout):
        spots = [(x + k, y, layer) for k in range(run)]
        if all(spot not in laid and can_landscape(layout, *spot, taken) for spot in spots):
            await landscape(session, garden, kind, spots)
            return


async def furnish_cottage(session: AsyncSession, garden: Garden) -> None:
    grid = GRIDS["cottage"]
    floor = sorted((x, y, 0) for x, y in grid.floor)
    slots = {"floor": floor, "rug": floor, "wall": sorted(grid.walls), "window": sorted(grid.windows)}
    placed = []
    for key in FURNITURE:
        piece = PIECES[key]
        furniture = (await buy_piece(session, garden, key, uuid4()))["furniture"]
        at = next(at for at in slots[piece.spot] if fits_indoors(grid, piece, *at, placed))
        await place_piece(session, garden, furniture.id, "cottage", *at)
        placed.append((piece, *at))


async def plant_bed(session: AsyncSession, garden: Garden, now: datetime, sown_on: date) -> None:
    decoration = (await buy_item(session, garden, BED, uuid4(), now))["decoration"]
    await place_near_cottage(session, garden, decoration)
    for key, x, y in BED_CROPS:
        entry = bed_crop(key)
        spot = Footprint(x, y, 2, 2)
        bed, _, rule = await claim_squares(session, garden, decoration.id, entry, spot)
        plant = Plant(
            pot_id=bed.pot_id, care_profile=await get_or_create_profile(session, entry), name=entry.name,
            stage=Stage.growing, created_at=now - timedelta(weeks=4),
        )
        session.add(plant)
        await session.flush()
        session.add(BedPlanting(plant_id=plant.id, x=x, y=y, w=2, h=2, count=rule.count(2, 2), sown_on=sown_on))


async def keep_history(session: AsyncSession, garden: Garden, now: datetime) -> None:
    """Weeks of care in the balcony pots: waterings at each pot's interval, a look every week, a stage change,
    picks, notes and photos, and two pots taken in last night."""
    zone = ZoneInfo(garden.timezone)
    today = now.astimezone(zone).date()
    first = today - timedelta(weeks=WEEKS)

    def at(day: date, hour: int) -> datetime:
        return datetime.combine(day, time(hour), zone)

    pots = await session.scalars(
        select(Pot)
        .join(Area)
        .where(Area.garden_id == garden.id, Area.kind == AreaKind.balcony)
        .options(selectinload(Pot.plants).selectinload(Plant.care_profile))
        .order_by(Pot.id)
    )
    for index, pot in enumerate(pots):
        step = max(1, round(min(plant.care_profile.water_interval_days for plant in pot.plants)))
        for days in range(1, (today - first).days, step):
            await add_log(session, garden, at(first + timedelta(days), 8), pot_id=pot.id, plant_id=pot.plants[0].id,
                          action=LogAction.watered)
        for plant in pot.plants:
            looks = [first + timedelta(days) for days in range(6, (today - first).days, 7)]
            for day in looks:
                await add_log(session, garden, at(day, 9), pot_id=pot.id, plant_id=plant.id, action=LogAction.looked_ok)
            plant.last_looked_on = looks[-1]
            if plant.name in GREW:
                await add_log(session, garden, at(today - timedelta(weeks=3), 10), pot_id=pot.id, plant_id=plant.id,
                              action=LogAction.grew, note=GREW[plant.name])
            for back, amount in enumerate(PICKS.get(plant.name, ())):
                await add_log(session, garden, at(today - timedelta(days=9 - 6 * back), 11), pot_id=pot.id,
                              plant_id=plant.id, action=LogAction.picked, amount=amount)
            if plant.name in PHOTOS:
                name = uuid4().hex + ".jpg"
                data = drawn_photo(index)
                settings.media_dir.mkdir(parents=True, exist_ok=True)
                (settings.media_dir / name).write_bytes(data)
                await add_pot_photo(session, garden, pot.id, name, len(data), at(today - timedelta(days=4), 17), plant.id)
            if plant.name in NOTES:
                await add_pot_note(session, garden, pot, NOTES[plant.name], at(today - timedelta(days=2), 18))
            if plant.name in SHELTERED:
                pot.sheltered = True
                await add_log(session, garden, at(today - timedelta(days=1), 19), pot_id=pot.id, plant_id=plant.id,
                              action=LogAction.sheltered)


async def establish(session: AsyncSession, garden: Garden, now: datetime) -> None:
    """Spends like a player who has kept the garden for weeks, through the same calls the game makes: the
    greenhouse with a sown tray, every cottage upgrade, a meadow, decorations, a planted bed, landscaping and
    furniture. What is left is set to COINS."""
    await build_greenhouse(session, garden)
    tray = await add_tray(session, garden, now)
    sowing = await sow(session, garden, tray.id, SowIn(catalogue_key=TRAY_CROP, cells=6), now - timedelta(days=12))
    await mark_sprouted(session, garden, sowing.plant_id, now - timedelta(days=5))
    for upgrade in HOME:
        await upgrade_home(session, garden, upgrade.key)
    await buy_land(session, garden, LAND, now - timedelta(weeks=3))
    for key in DECORATIONS:
        await place_near_cottage(session, garden, (await buy_item(session, garden, key, uuid4(), now))["decoration"])
    await plant_bed(session, garden, now, (now - timedelta(weeks=4)).date())
    for kind, run in LANDSCAPING:
        await lay_near_cottage(session, garden, kind, run)
    await furnish_cottage(session, garden)
    await keep_history(session, garden, now)
    garden.coins = COINS
