import logging
import time
from collections import defaultdict
from dataclasses import asdict
from datetime import date, datetime
from typing import Any
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select, true, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.animals.owned import owned_animals
from app.beds.store import add_bed, bed_areas, bed_items, beds_view, load_beds, require_empty_bed
from app.clock import garden_today
from app.farm.catalogue import (
    BEDS,
    CATALOGUE,
    HOME,
    ITEMS,
    LAMPS,
    LAND,
    LANDMARKS,
    LANDSCAPING,
    LAYERS,
    MADE,
    MATERIALS,
    PLOTS,
    SHOP,
    Item,
)
from app.farm.layout import POND_LAND, Building, FarmLayout, build_layout, can_landscape, can_place
from app.farm.purchases import own_once, spend
from app.farm.visitors import VISITORS
from app.garden.deps import LIVE_PLANTS
from app.garden.footprints import Footprint
from app.greenhouse.view import greenhouse_view
from app.interior.catalogue import FURNITURE
from app.interior.catalogue import MADE as MADE_FURNITURE
from app.interior.models import OwnedFurniture
from app.journal.lineage import rooting
from app.journal.service import fresh_milestones
from app.models import (
    Area,
    AreaKind,
    CareLog,
    Garden,
    LandPlot,
    LandscapeTile,
    LogAction,
    OwnedDecoration,
    Plant,
    Pot,
    Quest,
    QuestStatus,
    Sighting,
)
from app.quests.titles import quest_title
from app.season import season_on
from app.trials.view import trials_view
from app.wood.view import wood_view
from app.workshop.rack import rack_on_farm

logger = logging.getLogger(__name__)

# Indoor rooms and the open ground have no yard: a pot on the open ground stands at its own farm tile.
OFF_YARD = (AreaKind.indoor, AreaKind.ground)


async def load_layout(session: AsyncSession, garden: Garden) -> FarmLayout:
    areas = (
        await session.execute(
            select(Area.id, Area.width_ft, Area.depth_ft, Area.kind)
            .where(Area.garden_id == garden.id, Area.removed_at.is_(None), Area.kind.not_in(OFF_YARD))
            .where(Area.id.not_in(bed_areas()))
            .order_by(Area.sort_order, Area.id)
        )
    ).all()
    owned = (
        await session.execute(
            select(LandPlot.plot_key, LandPlot.trail, LandPlot.future).where(LandPlot.garden_id == garden.id)
        )
    ).all()
    yards = [(area_id, width, depth) for area_id, width, depth, kind in areas if kind is not AreaKind.nursery]
    trails = {key: trail for key, trail, _ in owned if trail}
    pond = any(key == POND_LAND and future == "pond" for key, _, future in owned)
    return build_layout(yards, {key for key, _, _ in owned}, len(yards) < len(areas), trails, pond)


async def lock_farm(session: AsyncSession, garden: Garden) -> None:
    """Placing a decoration and redrawing the yards queue on the garden row, so each sees what the other committed.
    FOR NO KEY UPDATE, as for the pot in `water_pot`: rows that reference the garden can still be inserted."""
    await session.execute(select(Garden.id).where(Garden.id == garden.id).with_for_update(key_share=True))


def footprint_on_farm(layout: FarmLayout, pot: Pot, kind: AreaKind) -> Footprint:
    if kind is AreaKind.ground:
        return Footprint(pot.x, pot.y, pot.w, pot.h)
    yard = layout.yards[pot.area_id]
    return Footprint(yard.x + pot.x, yard.y + pot.y, pot.w, pot.h)


def fits(layout: FarmLayout, item: Item, x: int, y: int, turns: int, taken: set[tuple[int, int]]) -> bool:
    return all(can_place(layout, tx, ty, taken) for tx, ty in item.tiles(x, y, turns))


def building_out(building: Building) -> dict[str, Any]:
    return {**asdict(building.rect), "door": building.door}


async def farm_view(session: AsyncSession, garden: Garden, now: datetime) -> dict[str, Any]:
    """Every read sees one snapshot: an area added between the layout and the pots would otherwise have a pot with
    no yard."""
    started = time.perf_counter()
    await session.commit()
    await session.connection(execution_options={"isolation_level": "REPEATABLE READ"})
    hero = (
        await session.execute(
            select(Garden.coins, Garden.xp, Garden.outfit, Garden.beard, Garden.home_level).where(Garden.id == garden.id)
        )
    ).one()
    layout = await load_layout(session, garden)
    pots = (
        await session.execute(
            select(Pot, Area.room, Area.kind)
            .join(Area)
            .where(Area.garden_id == garden.id, Area.removed_at.is_(None), Pot.removed_at.is_(None))
            .where(Area.kind != AreaKind.nursery)
            .order_by(Area.sort_order, Area.id, Pot.id)
            .options(LIVE_PLANTS)
        )
    ).all()
    plants = [plant for pot, *_ in pots for plant in pot.plants]
    fresh = await fresh_milestones(session, garden, plants, now)
    latest = (
        select(CareLog.action, CareLog.created_at)
        .where(CareLog.garden_id == garden.id, CareLog.pot_id == Pot.id, CareLog.action != LogAction.noted)
        .order_by(CareLog.created_at.desc(), CareLog.id.desc())
        .limit(1)
        .lateral()
    )
    last_care = await session.execute(
        select(Pot.id.label("pot_id"), latest.c.action, latest.c.created_at)
        .join(latest, true())
        .where(Pot.id.in_([pot.id for pot, *_ in pots]))
    )
    last_care_of = {row.pot_id: row for row in last_care}
    quests = await session.execute(
        select(Quest.pot_id, Quest.kind, Plant.name)
        .join(Plant, Plant.id == Quest.plant_id)
        .where(Quest.garden_id == garden.id, Quest.day == garden_today(garden.timezone, now))
        .where(Quest.status == QuestStatus.open, Plant.removed_at.is_(None))
        .order_by(Quest.id)
    )
    beds = await load_beds(session, garden)
    bed_names = {bed.pot_id: bed.area.name for bed in beds}
    open_quests = defaultdict(list)
    open_kinds = defaultdict(list)
    for pot_id, kind, plant_name in quests:
        open_quests[pot_id].append(quest_title(kind, plant_name, bed=bed_names.get(pot_id)))
        open_kinds[pot_id].append(kind)
    decorations = await session.scalars(
        select(OwnedDecoration).where(OwnedDecoration.garden_id == garden.id).order_by(OwnedDecoration.id)
    )
    furniture = await session.scalars(
        select(OwnedFurniture).where(OwnedFurniture.garden_id == garden.id).order_by(OwnedFurniture.id)
    )
    areas = await session.execute(select(Area.id, Area.name, Area.kind).where(Area.garden_id == garden.id))
    area_of = {row.id: row for row in areas}
    bed_at = {bed.pot_id: bed.footprint for bed in beds}

    def on_farm(pot: Pot, kind: AreaKind) -> Footprint | None:
        return bed_at[pot.id] if pot.id in bed_at else footprint_on_farm(layout, pot, kind)

    def pot_out(pot: Pot, at: Footprint) -> dict[str, Any]:
        return {
            "id": pot.id,
            "tile_x": at.x,
            "tile_y": at.y,
            "w": at.w,
            "h": at.h,
            "tiles": at.tiles(),
            "size": pot.size,
            "sheltered": pot.sheltered,
            "plants": pot.plants,
            "last_care": last_care_of.get(pot.id),
            "open_quests": open_quests[pot.id],
            "open_quest_kinds": open_kinds[pot.id],
            "new_milestone": any(plant.id in fresh for plant in pot.plants),
        }

    view = {
        "coins": hero.coins,
        "xp": hero.xp,
        "outfit": hero.outfit,
        "beard": hero.beard,
        "layout": {
            "width": layout.width,
            "height": layout.height,
            "rows": layout.rows,
            "yards": [
                {"area_id": area_id, "name": area_of[area_id].name, "kind": area_of[area_id].kind, **asdict(yard)}
                for area_id, yard in layout.yards.items()
            ],
            "cottage": building_out(layout.cottage),
            "shop": building_out(layout.shop),
            "shed": building_out(layout.shed),
            "greenhouse": layout.greenhouse and building_out(layout.greenhouse),
            "spawn": layout.spawn,
        },
        "pots": [pot_out(pot, at) for pot, room, kind in pots if room is None and (at := on_farm(pot, kind))],
        "indoor_pots": [
            {**pot_out(pot, Footprint(pot.x, pot.y, pot.w, pot.h)), "room": room}
            for pot, room, _ in pots
            if room is not None
        ],
        "catalogue": CATALOGUE,
        "landmarks": LANDMARKS,
        "made": MADE,
        "wood": await wood_view(session, garden, garden_today(garden.timezone, now)),
        "decorations": decorations.all(),
        "beds": await beds_view(session, beds, await trials_view(session, garden, beds, garden_today(garden.timezone, now))),
        "home_level": hero.home_level,
        "animals": await owned_animals(session, garden),
        "home": HOME,
        "land": [
            {**asdict(plot), **asdict(layout.land[plot.key]), "owned": plot.key in layout.owned} for plot in LAND
        ],
        "landscape": (
            await session.scalars(
                select(LandscapeTile).where(LandscapeTile.garden_id == garden.id).order_by(LandscapeTile.id)
            )
        ).all(),
        "landscaping": LANDSCAPING,
        "pieces": (*FURNITURE, *MADE_FURNITURE),
        "furniture": furniture.all(),
        "greenhouse": await greenhouse_view(session, garden, garden_today(garden.timezone, now)),
        "rooting": await rooting(session, garden),
        **await rack_on_farm(session, garden, garden_today(garden.timezone, now)),
    }
    logger.info(
        "[farm_view] garden=%s day=%s pots=%s plants=%s fresh=%s ms=%.0f",
        garden.id, garden_today(garden.timezone, now), len(pots), len(plants), len(fresh),
        (time.perf_counter() - started) * 1000,
    )
    return view


async def buy_item(
    session: AsyncSession, garden: Garden, item_key: str, request_id: UUID, now: datetime
) -> dict[str, Any]:
    item = SHOP.get(item_key)
    if item is None:
        raise HTTPException(404, "Item not found.")
    decoration, coins = await own_once(session, OwnedDecoration, garden, item.key, request_id)
    if coins is not None:
        logger.info("[buy] garden=%s item=%s request=%s repeat_of=%s", garden.id, item.key, request_id, decoration.id)
        return {"coins": coins, "decoration": decoration}
    if item.season and item.season != season_on(garden_today(garden.timezone, now), garden.latitude):
        raise HTTPException(409, f"{item.name} comes back to the shop in {item.season}.")
    coins = await spend(session, garden, item.price, item.level)
    if item in BEDS:
        await add_bed(session, garden, decoration, now)
    logger.info(
        "[buy] garden=%s item=%s price=%s coins=%s decoration=%s", garden.id, item.key, item.price, coins, decoration.id
    )
    return {"coins": coins, "decoration": decoration}


async def upgrade_home(session: AsyncSession, garden: Garden, key: str) -> dict[str, Any]:
    """Each upgrade is bought by name, and upgrades queue on the garden row, so a second tap on the same one finds it
    built instead of buying the next."""
    step = next((index for index, upgrade in enumerate(HOME) if upgrade.key == key), None)
    if step is None:
        raise HTTPException(404, "Upgrade not found.")
    upgrade = HOME[step]
    await lock_farm(session, garden)
    built = await session.scalar(select(Garden.home_level).where(Garden.id == garden.id))
    if built > step:
        raise HTTPException(409, f"{upgrade.name} is already built.")
    if built < step:
        raise HTTPException(409, f"{HOME[built].name} comes first.")
    coins = await spend(session, garden, upgrade.price, upgrade.level)
    await session.execute(
        update(Garden)
        .where(Garden.id == garden.id)
        .values(home_level=step + 1)
        .execution_options(synchronize_session=False)
    )
    logger.info(
        "[upgrade_home] garden=%s upgrade=%s price=%s coins=%s home_level=%s",
        garden.id, upgrade.key, upgrade.price, coins, step + 1,
    )
    return {"coins": coins, "home_level": step + 1}
async def buy_land(session: AsyncSession, garden: Garden, plot_key: str, now: datetime) -> dict[str, Any]:
    """Purchases of land queue on the garden row, so a second sees the first's plot and pays nothing."""
    plot = PLOTS.get(plot_key)
    if plot is None:
        raise HTTPException(404, "Land not found.")
    await lock_farm(session, garden)
    owned = await session.scalar(
        select(LandPlot.id).where(LandPlot.garden_id == garden.id, LandPlot.plot_key == plot.key)
    )
    if owned is not None:
        raise HTTPException(409, f"{plot.name} is already yours.")
    coins = await spend(session, garden, plot.price, plot.level)
    session.add(LandPlot(garden_id=garden.id, plot_key=plot.key, bought_at=now))
    logger.info("[buy_land] garden=%s plot=%s price=%s coins=%s", garden.id, plot.key, plot.price, coins)
    return {"coins": coins, "key": plot.key}


async def get_decoration(session: AsyncSession, garden: Garden, decoration_id: int) -> OwnedDecoration:
    """Placing, storing and redrawing queue on the garden row, and the decoration is read after the lock."""
    await lock_farm(session, garden)
    decoration = await session.scalar(
        select(OwnedDecoration)
        .where(OwnedDecoration.id == decoration_id, OwnedDecoration.garden_id == garden.id)
        .execution_options(populate_existing=True)
    )
    if decoration is None:
        raise HTTPException(404, "Decoration not found.")
    return decoration


async def sized_items(session: AsyncSession, garden: Garden) -> dict[int, Item]:
    """Each decoration's item by its id, the vegetable beds at the size they are set to."""
    beds = await bed_items(session, garden)
    keys = await session.execute(
        select(OwnedDecoration.id, OwnedDecoration.item_key).where(OwnedDecoration.garden_id == garden.id)
    )
    return {decoration_id: beds.get(decoration_id, ITEMS[key]) for decoration_id, key in keys}


async def decoration_tiles(session: AsyncSession, garden: Garden, skip: int | None = None) -> set[tuple[int, int]]:
    placed = await session.execute(
        select(OwnedDecoration.id, OwnedDecoration.x, OwnedDecoration.y, OwnedDecoration.turns).where(
            OwnedDecoration.garden_id == garden.id,
            OwnedDecoration.id.is_distinct_from(skip),
            OwnedDecoration.x.is_not(None),
        )
    )
    items = await sized_items(session, garden)
    return {tile for other in placed for tile in items[other.id].tiles(other.x, other.y, other.turns)}


async def landscape_plants(session: AsyncSession, garden: Garden) -> set[tuple[int, int]]:
    plants = await session.execute(
        select(LandscapeTile.x, LandscapeTile.y)
        .where(LandscapeTile.garden_id == garden.id, LandscapeTile.layer == "plant")
    )
    return {(plant.x, plant.y) for plant in plants}


async def ground_pot_tiles(session: AsyncSession, garden: Garden, skip: int | None = None) -> set[tuple[int, int]]:
    pots = await session.execute(
        select(Pot.x, Pot.y, Pot.w, Pot.h)
        .join(Area)
        .where(Area.garden_id == garden.id, Area.kind == AreaKind.ground, Area.removed_at.is_(None))
        .where(Pot.removed_at.is_(None), Pot.id.is_distinct_from(skip))
    )
    return {tile for pot in pots for tile in Footprint(*pot).tiles()}


def on_ground(layout: FarmLayout, spot: Footprint, taken: set[tuple[int, int]]) -> bool:
    return all(can_place(layout, x, y, taken) for x, y in spot.tiles())


def nearest_ground(layout: FarmLayout, spot: Footprint, taken: set[tuple[int, int]]) -> Footprint | None:
    spots = (Footprint(x, y, spot.w, spot.h) for y in range(layout.height) for x in range(layout.width))
    return min(
        (free for free in spots if on_ground(layout, free, taken)),
        key=lambda free: (free.x - spot.x) ** 2 + (free.y - spot.y) ** 2,
        default=None,
    )


async def landscape(
    session: AsyncSession, garden: Garden, kind: str | None, spots: list[tuple[int, int, str]]
) -> dict[str, Any]:
    """One stroke of one material, or of grass (`kind` None) clearing what was laid. Only the spots it changes are
    paid for, and strokes queue on the garden row so two at once never pay twice for a tile."""
    material = MATERIALS.get(kind) if kind else None
    if kind and material is None:
        raise HTTPException(404, "Material not found.")
    await lock_farm(session, garden)
    if material:
        layout = await load_layout(session, garden)
        taken = await decoration_tiles(session, garden) | await ground_pot_tiles(session, garden)
        if not all(
            layer in LAYERS[material.layer] and can_landscape(layout, x, y, layer, taken) for x, y, layer in spots
        ):
            raise HTTPException(409, "That can't go there.")
    laid = {
        (tile.x, tile.y, tile.layer): tile
        for tile in await session.scalars(select(LandscapeTile).where(LandscapeTile.garden_id == garden.id))
    }
    changed = [spot for spot in dict.fromkeys(spots) if (laid[spot].kind if spot in laid else None) != kind]
    spent = material.price * len(changed) if material else 0
    coins = await spend(session, garden, spent)
    for x, y, layer in changed:
        tile = laid.get((x, y, layer))
        if tile and kind:
            tile.kind = kind
        elif tile:
            await session.delete(tile)
        else:
            session.add(LandscapeTile(garden_id=garden.id, x=x, y=y, layer=layer, kind=kind))
    logger.info(
        "[landscape] garden=%s kind=%s spots=%s changed=%s spent=%s coins=%s",
        garden.id, kind, len(spots), len(changed), spent, coins,
    )
    return {"coins": coins, "spent": spent}


async def place_decoration(
    session: AsyncSession, garden: Garden, decoration_id: int, x: int, y: int, turns: int
) -> OwnedDecoration:
    decoration = await get_decoration(session, garden, decoration_id)
    taken = (
        await decoration_tiles(session, garden, decoration.id)
        | await landscape_plants(session, garden)
        | await ground_pot_tiles(session, garden)
    )
    item = (await sized_items(session, garden))[decoration.id]
    if not fits(await load_layout(session, garden), item, x, y, turns, taken):
        raise HTTPException(409, "That spot is taken.")
    decoration.x, decoration.y, decoration.turns = x, y, turns
    logger.info(
        "[place] garden=%s decoration=%s item=%s x=%s y=%s turns=%s",
        garden.id, decoration.id, decoration.item_key, x, y, turns,
    )
    return decoration


async def switch_lamp(session: AsyncSession, garden: Garden, decoration_id: int, lit: bool) -> OwnedDecoration:
    decoration = await get_decoration(session, garden, decoration_id)
    if decoration.item_key not in LAMPS:
        raise HTTPException(409, "Only a lamp switches on and off.")
    decoration.lit = lit
    logger.info("[switch_lamp] garden=%s decoration=%s item=%s lit=%s", garden.id, decoration.id, decoration.item_key, lit)
    return decoration


async def store_decoration(session: AsyncSession, garden: Garden, decoration_id: int) -> OwnedDecoration:
    await require_empty_bed(session, decoration_id)
    decoration = await get_decoration(session, garden, decoration_id)
    decoration.x = decoration.y = None
    logger.info("[store] garden=%s decoration=%s item=%s", garden.id, decoration.id, decoration.item_key)
    return decoration


async def reconcile_decorations(session: AsyncSession, garden: Garden) -> None:
    await lock_farm(session, garden)
    layout = await load_layout(session, garden)
    placed = await session.scalars(
        select(OwnedDecoration).where(OwnedDecoration.garden_id == garden.id, OwnedDecoration.x.is_not(None))
    )
    items = await sized_items(session, garden)
    returned = [
        decoration
        for decoration in placed
        if not fits(layout, items[decoration.id], decoration.x, decoration.y, decoration.turns, set())
    ]
    for decoration in returned:
        decoration.x = decoration.y = None
    if returned:
        logger.info(
            "[reconcile_decorations] garden=%s size=%sx%s returned=%s",
            garden.id, layout.width, layout.height, [decoration.id for decoration in returned],
        )
    await settle_ground_pots(session, garden, layout)


async def settle_ground_pots(session: AsyncSession, garden: Garden, layout: FarmLayout) -> None:
    """A redrawn map can put a fence, a yard or a building over a pot on the open ground: it moves to the nearest
    free grass, since a pot, unlike a decoration, cannot wait in the shed."""
    pots = (
        await session.scalars(
            select(Pot)
            .join(Area)
            .where(Area.garden_id == garden.id, Area.kind == AreaKind.ground, Area.removed_at.is_(None))
            .where(Pot.removed_at.is_(None))
            .order_by(Pot.id)
        )
    ).all()
    taken = await decoration_tiles(session, garden) | await landscape_plants(session, garden)
    taken |= {tile for pot in pots for tile in Footprint(pot.x, pot.y, pot.w, pot.h).tiles()}
    for pot in pots:
        spot = Footprint(pot.x, pot.y, pot.w, pot.h)
        taken.difference_update(spot.tiles())
        if not on_ground(layout, spot, taken):
            moved = nearest_ground(layout, spot, taken) or spot
            logger.info("[settle_ground_pots] pot=%s from=%s,%s to=%s,%s", pot.id, pot.x, pot.y, moved.x, moved.y)
            pot.x, pot.y, spot = moved.x, moved.y, moved
        taken.update(spot.tiles())


async def reconcile_every_garden(session: AsyncSession) -> None:
    """At start-up: decorations are tiles of a map drawn afresh from the areas, so a change to how it is drawn can
    strand one where the hero walks."""
    for garden in await session.scalars(select(Garden)):
        await reconcile_decorations(session, garden)
    await session.commit()


async def list_sightings(session: AsyncSession, garden: Garden) -> list[Sighting]:
    sightings = await session.scalars(
        select(Sighting).where(Sighting.garden_id == garden.id).order_by(Sighting.first_seen_at, Sighting.kind)
    )
    return list(sightings)


def require_visitor(kind: str) -> None:
    if kind not in VISITORS:
        raise HTTPException(404, "Visitor not found.")


async def _sighting(session: AsyncSession, garden: Garden, kind: str) -> Sighting:
    return (
        await session.scalars(
            select(Sighting)
            .where(Sighting.garden_id == garden.id, Sighting.kind == kind)
            .execution_options(populate_existing=True)
        )
    ).one()


async def record_sighting(session: AsyncSession, garden: Garden, kind: str, now: datetime) -> Sighting:
    """The first meeting is the one kept: meeting a visitor again, or saving the same meeting twice, changes nothing."""
    require_visitor(kind)
    new = insert(Sighting).values(garden_id=garden.id, kind=kind, first_seen_at=now)
    met = await session.scalar(
        new.on_conflict_do_update(
            index_elements=[Sighting.garden_id, Sighting.kind],
            set_={"first_seen_at": func.coalesce(Sighting.first_seen_at, new.excluded.first_seen_at)},
        ).returning(Sighting.first_seen_at)
    )
    logger.info("[record_sighting] garden=%s kind=%s new=%s", garden.id, kind, met == now)
    return await _sighting(session, garden, kind)


async def log_real_sighting(
    session: AsyncSession, garden: Garden, kind: str, seen_on: date, photo_path: str | None, now: datetime
) -> tuple[Sighting, str | None]:
    """One more of this kind seen in his real garden, on a day up to today. It never counts as the farm meeting it. A
    new photo takes the place of the one before, whose file name comes back for removal once this commits."""
    if seen_on > garden_today(garden.timezone, now):
        raise HTTPException(422, "A sighting can't be after today.")
    before = await session.scalar(
        select(Sighting.real_photo_path).where(Sighting.garden_id == garden.id, Sighting.kind == kind)
    )
    new = insert(Sighting).values(
        garden_id=garden.id, kind=kind, real_count=1, real_last_seen_on=seen_on, real_photo_path=photo_path
    )
    await session.execute(
        new.on_conflict_do_update(
            index_elements=[Sighting.garden_id, Sighting.kind],
            set_={
                "real_count": Sighting.real_count + 1,
                "real_last_seen_on": func.greatest(Sighting.real_last_seen_on, seen_on),
                "real_photo_path": func.coalesce(new.excluded.real_photo_path, Sighting.real_photo_path),
            },
        )
    )
    sighting = await _sighting(session, garden, kind)
    logger.info(
        "[log_real_sighting] garden=%s kind=%s count=%s last=%s photo=%s",
        garden.id, kind, sighting.real_count, sighting.real_last_seen_on, photo_path is not None,
    )
    return sighting, before if photo_path and before else None
