import asyncio
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.farm.catalogue import ITEMS, LAND
from app.farm.layout import build_layout
from app.farm.service import reconcile_every_garden
from app.models import (
    Area,
    AreaKind,
    CareProfile,
    Garden,
    LandPlot,
    LogAction,
    OwnedDecoration,
    Plant,
    Pot,
    PotSize,
    Quest,
    QuestKind,
    QuestStatus,
    Room,
    Stage,
    Sun,
    WeatherDay,
)
from app.quests.economy import level_need
from app.season import Season
from tests.conftest import DEFAULT_NOW, add_log
from tests.fakes import HERB_LOOK

TODAY = date(2026, 1, 15)
FREE = (10, 20)
ONE_AREA = build_layout([(1, 10, 3)])
NOT_ENOUGH = {"detail": "Not enough coins."}
TAKEN = {"detail": "That spot is taken."}
NO_DECORATION = {"detail": "Decoration not found."}
LEVEL_FOUR_XP = 712
LEVEL_SIXTEEN_XP = sum(level_need(level) for level in range(1, 16))
ON_THE_MEADOW = (45, 10)
CATALOGUE = [
    {"key": "fence", "name": "Fence", "price": 40, "level": 1, "walkable": False},
    {"key": "stepping_stone", "name": "Stepping stone", "price": 30, "level": 1, "walkable": True},
    {"key": "flower_bed", "name": "Flower bed", "price": 80, "level": 1, "walkable": False},
    {"key": "signpost", "name": "Signpost", "price": 120, "level": 2, "walkable": False},
    {"key": "barrel", "name": "Barrel", "price": 150, "level": 2, "walkable": False},
    {"key": "lantern", "name": "Lantern", "price": 240, "level": 3, "walkable": False},
    {"key": "bench", "name": "Bench", "price": 380, "level": 3, "walkable": False},
    {"key": "well", "name": "Well", "price": 520, "level": 4, "walkable": False},
    {"key": "wind_chime", "name": "Wind chime", "price": 300, "level": 6, "walkable": False},
    {"key": "bird_bath", "name": "Bird bath", "price": 450, "level": 9, "walkable": False},
    {"key": "beehive", "name": "Beehive", "price": 650, "level": 10, "walkable": False},
    {"key": "trellis_arch", "name": "Trellis arch", "price": 400, "level": 12, "walkable": True},
    {"key": "henhouse", "name": "Henhouse", "price": 900, "level": 12, "walkable": False, "w": 3, "h": 2},
    {"key": "sundial", "name": "Sundial", "price": 600, "level": 16, "walkable": False},
    {"key": "lamp_post", "name": "Lamp post", "price": 500, "level": 20, "walkable": False},
    {"key": "pond", "name": "Pond", "price": 700, "level": 24, "walkable": False, "w": 2, "h": 2},
    {"key": "mailbox", "name": "Mailbox", "price": 140, "level": 2, "walkable": False},
    {"key": "garden_chair", "name": "Garden chair", "price": 160, "level": 2, "walkable": False},
    {"key": "garden_table", "name": "Garden table", "price": 220, "level": 3, "walkable": False},
    {"key": "picnic_blanket", "name": "Picnic blanket", "price": 180, "level": 3, "walkable": False, "w": 2},
    {"key": "raised_bed", "name": "Raised bed", "price": 260, "level": 4, "walkable": False, "w": 2},
    {"key": "watering_can_stand", "name": "Watering-can stand", "price": 80, "level": 2, "walkable": False},
    {"key": "adirondack_chair", "name": "Adirondack chair", "price": 320, "level": 5, "walkable": False},
    {"key": "large_planter", "name": "Large planter", "price": 100, "level": 3, "walkable": False},
    {"key": "bird_feeder", "name": "Bird feeder", "price": 90, "level": 3, "walkable": False},
    {"key": "log_pile", "name": "Log pile", "price": 120, "level": 3, "walkable": False},
    {"key": "nest_box", "name": "Nest box", "price": 160, "level": 4, "walkable": False},
    {"key": "bee_hotel", "name": "Bee hotel", "price": 180, "level": 5, "walkable": False},
    {"key": "winter_feeder", "name": "Winter feeder", "price": 220, "level": 6, "walkable": False},
    {"key": "garden_barrow", "name": "Garden wheelbarrow", "price": 300, "level": 8, "walkable": False},
    {"key": "bistro_set", "name": "Bistro set", "price": 420, "level": 9, "walkable": False, "w": 2},
    {"key": "trough_planter", "name": "Trough planter", "price": 340, "level": 11, "walkable": False, "w": 2},
    {"key": "lantern_trio", "name": "Lantern trio", "price": 360, "level": 13, "walkable": False},
    {"key": "parasol", "name": "Parasol", "price": 380, "level": 14, "walkable": False},
    {"key": "fire_pit", "name": "Fire pit", "price": 600, "level": 17, "walkable": False},
    {"key": "potting_bench", "name": "Potting bench", "price": 520, "level": 19, "walkable": False, "w": 2},
    {"key": "bird_table", "name": "Bird table", "price": 380, "level": 21, "walkable": False},
    {"key": "string_lights", "name": "String-light poles", "price": 600, "level": 23, "walkable": False, "w": 2},
    {"key": "sundial_planter", "name": "Sundial planter", "price": 520, "level": 26, "walkable": False},
    {"key": "porch_swing", "name": "Porch swing", "price": 850, "level": 29, "walkable": False, "w": 2},
    {"key": "heron_statue", "name": "Heron statue", "price": 650, "level": 32, "walkable": False},
    {"key": "hammock_stand", "name": "Hammock stand", "price": 900, "level": 35, "walkable": False, "w": 2},
    {"key": "armillary", "name": "Armillary sphere", "price": 900, "level": 38, "walkable": False},
    {"key": "pergola", "name": "Pergola", "price": 1200, "level": 40, "walkable": True, "w": 2, "h": 2},
    {"key": "fountain", "name": "Fountain", "price": 1400, "level": 45, "walkable": False, "w": 2, "h": 2},
    {"key": "gazebo", "name": "Gazebo", "price": 1900, "level": 50, "walkable": False, "w": 3, "h": 3},
    {"key": "sky_watch", "name": "Sky-watch blanket", "price": 340, "level": 1, "walkable": False, "w": 2},
    {"key": "moth_sheet", "name": "Moth sheet", "price": 280, "level": 1, "walkable": False},
    {"key": "blossom_planter", "name": "Blossom planter", "price": 200, "level": 1, "walkable": False, "season": "spring"},
    {"key": "birdhouse", "name": "Birdhouse", "price": 240, "level": 1, "walkable": False, "season": "spring"},
    {"key": "bulb_basket", "name": "Basket of bulbs", "price": 160, "level": 1, "walkable": False, "season": "spring"},
    {"key": "deck_chair", "name": "Deck chair", "price": 260, "level": 1, "walkable": False, "season": "summer"},
    {"key": "hammock", "name": "Hammock", "price": 380, "level": 1, "walkable": False, "w": 2, "season": "summer"},
    {"key": "citrus_crate", "name": "Citrus crate", "price": 220, "level": 1, "walkable": False, "season": "summer"},
    {"key": "pumpkin_stack", "name": "Pumpkin stack", "price": 250, "level": 1, "walkable": False, "season": "autumn"},
    {"key": "leaf_pile", "name": "Leaf pile", "price": 200, "level": 1, "walkable": True, "season": "autumn"},
    {"key": "wheelbarrow", "name": "Harvest wheelbarrow", "price": 310, "level": 1, "walkable": False, "season": "autumn"},
    {"key": "frosted_evergreen", "name": "Frosted evergreen", "price": 320, "level": 1, "walkable": False,
     "season": "winter"},
    {"key": "brazier", "name": "Brazier", "price": 420, "level": 1, "walkable": False, "season": "winter"},
    {"key": "woodpile", "name": "Woodpile", "price": 260, "level": 1, "walkable": False, "season": "winter"},
    {"key": "veg_bed_4x4", "name": "Vegetable bed, 4 x 4 ft", "price": 300, "level": 4, "walkable": False, "w": 4, "h": 4},
    {"key": "veg_bed_4x8", "name": "Vegetable bed, 4 x 8 ft", "price": 440, "level": 6, "walkable": False, "w": 8, "h": 4},
    {"key": "veg_bed_8x8", "name": "Vegetable plot, 8 x 8 ft", "price": 780, "level": 12, "walkable": False, "w": 8, "h": 8},
    {"key": "veg_plot_16x16", "name": "Vegetable plot, 16 x 16 ft", "price": 3600, "level": 28, "walkable": False, "w": 16,
     "h": 16},
]
CATALOGUE = [{"w": 1, "h": 1, "season": None, **item} for item in CATALOGUE]
SEASONAL = [item["key"] for item in CATALOGUE if item["season"]]
MID_SEASON = {
    Season.spring: datetime(2026, 4, 15, 18, tzinfo=UTC),
    Season.summer: datetime(2026, 7, 15, 18, tzinfo=UTC),
    Season.autumn: datetime(2026, 10, 15, 18, tzinfo=UTC),
    Season.winter: DEFAULT_NOW,
}
NEW_ITEMS = ["wind_chime", "bird_bath", "trellis_arch", "sundial", "lamp_post", "pond"]
UNUSABLE = {
    "tree corner": (0, 0),
    "inner tree ring": (1, 20),
    "fence": (ONE_AREA.yards[1].x - 2, ONE_AREA.yards[1].y),
    "yard ring": (ONE_AREA.yards[1].x - 1, ONE_AREA.yards[1].y),
    "yard": (ONE_AREA.yards[1].x, ONE_AREA.yards[1].y),
    "yard gate": (ONE_AREA.yards[1].x + 5, ONE_AREA.yards[1].y - 2),
    "path": (12, ONE_AREA.spawn[1]),
    "cottage": (ONE_AREA.cottage.rect.x, ONE_AREA.cottage.rect.y),
    "shop": (ONE_AREA.shop.rect.x, ONE_AREA.shop.rect.y),
    "shed": (ONE_AREA.shed.rect.x, ONE_AREA.shed.rect.y),
    "cottage door": ONE_AREA.cottage.door,
    "shop door": ONE_AREA.shop.door,
    "shed door": ONE_AREA.shed.door,
    "spawn": ONE_AREA.spawn,
    "left of the map": (-1, 20),
    "above the map": (10, -1),
    "right of the map": (ONE_AREA.width, 20),
    "below the map": (10, ONE_AREA.height),
    "far away": (10**12, 10**12),
}


async def farm(client) -> dict:
    response = await client.get("/api/farm")
    assert response.status_code == 200
    return response.json()


async def buy(client, item_key: str):
    return await client.post("/api/farm/buy", json={"item_key": item_key})


async def place(client, decoration: OwnedDecoration, spot: tuple[int, int], turns: int = 0):
    return await client.post(
        f"/api/farm/decorations/{decoration.id}/place", json={"x": spot[0], "y": spot[1], "turns": turns}
    )


async def store(client, decoration: OwnedDecoration):
    return await client.post(f"/api/farm/decorations/{decoration.id}/store")


async def buy_land(client, plot_key: str):
    return await client.post(f"/api/farm/land/{plot_key}")


async def land(session) -> list[str]:
    return list(await session.scalars(select(LandPlot.plot_key).order_by(LandPlot.id)))


async def give(session, coins: int, xp: int = LEVEL_FOUR_XP) -> None:
    await session.execute(update(Garden).values(coins=coins, xp=xp))
    await session.commit()


async def coins(session) -> int:
    return await session.scalar(select(Garden.coins))


async def spots(session) -> list[tuple]:
    rows = await session.execute(
        select(OwnedDecoration.item_key, OwnedDecoration.x, OwnedDecoration.y).order_by(OwnedDecoration.id)
    )
    return [tuple(row) for row in rows]


async def turns(session) -> list[int]:
    return list(await session.scalars(select(OwnedDecoration.turns).order_by(OwnedDecoration.id)))


async def own(session, garden: Garden, item_key: str, spot: tuple = (None, None), turns: int = 0) -> OwnedDecoration:
    decoration = OwnedDecoration(garden_id=garden.id, item_key=item_key, x=spot[0], y=spot[1], turns=turns)
    session.add(decoration)
    await session.commit()
    return decoration


async def add_quest(session, plant: Plant, kind: QuestKind, day: date = TODAY, status=QuestStatus.open) -> None:
    session.add(
        Quest(garden_id=1, day=day, kind=kind, pot_id=plant.pot_id, plant_id=plant.id, reason="", reward_coins=10,
              status=status)
    )
    await session.commit()


@pytest.fixture
async def other_area(session, area):
    other_area = Area(garden_id=area.garden_id, name="Patio", width_ft=9, depth_ft=9, sun=Sun.S, rain_reaches=False,
                      sort_order=1)
    session.add(other_area)
    await session.commit()
    return other_area


@pytest.fixture
async def owned_lantern(session, garden):
    return await own(session, garden, "lantern")


@pytest.fixture
async def placed_bench(session, garden):
    return await own(session, garden, "bench", FREE)


@pytest.fixture
async def placed_bench_below_yard(session, garden, area):
    """Two rows below the yard's fence: open grass now, yard floor once the area is 12 ft deep."""
    yard = build_layout([(area.id, area.width_ft, area.depth_ft)]).yards[area.id]
    return await own(session, garden, "bench", (yard.x, yard.y + yard.h + 3))


async def test_an_indoor_area_is_a_cottage_room_not_a_yard_and_its_pots_are_indoors(client, session, area, plant):
    kitchen = Area(garden_id=area.garden_id, name="Kitchen", width_ft=6, depth_ft=6, sun=Sun.E, rain_reaches=False,
                   sort_order=1, kind=AreaKind.indoor, room=Room.kitchen)
    session.add(kitchen)
    await session.flush()
    session.add(Pot(area_id=kitchen.id, x=2, y=1, size=PotSize.S, created_at=DEFAULT_NOW, plants=[
        Plant(care_profile_id=plant.care_profile_id, name="fern", stage=Stage.growing)
    ]))
    await session.commit()
    await add_quest(session, (await session.scalars(select(Plant).where(Plant.name == "fern"))).one(), QuestKind.water)

    payload = await farm(client)

    assert [yard["area_id"] for yard in payload["layout"]["yards"]] == [area.id]
    assert [pot["id"] for pot in payload["pots"]] == [1]
    [indoor] = payload["indoor_pots"]
    assert {key: indoor[key] for key in ("id", "room", "tile_x", "tile_y", "tiles", "size", "open_quest_kinds")} == {
        "id": 2, "room": "kitchen", "tile_x": 2, "tile_y": 1, "tiles": [[2, 1]], "size": "S", "open_quest_kinds": ["water"]
    }
    assert [plant["name"] for plant in indoor["plants"]] == ["fern"]


async def test_farm_needs_a_garden(client):
    response = await client.get("/api/farm")

    assert response.status_code == 404 and response.json() == {"detail": "No garden yet."}


async def test_farm_payload_mirrors_pots(client, pot, plant):
    payload = await farm(client)
    yard = payload["layout"]["yards"][0]

    assert set(payload) == {"coins", "xp", "level", "level_xp", "next_level_xp", "outfit", "beard", "layout", "pots", "indoor_pots", "catalogue", "landmarks", "made", "wood", "decorations", "beds",
                            "home_level", "animals", "home", "land", "landscape", "landscaping",
                            "pieces", "furniture", "greenhouse", "rooting", "door_wreath", "hung_bunches"}
    assert yard == {"area_id": 1, "name": "Balcony", "kind": "balcony", "x": 5, "y": 9, "w": 10, "h": 3}
    assert payload["pots"][0]["tile_x"] == yard["x"] + pot.x and payload["pots"][0]["tile_y"] == yard["y"] + pot.y
    assert payload["pots"][0]["plants"][0]["name"] == "basil"
    assert payload["pots"] == [
        {"id": 1, "tile_x": 5, "tile_y": 9, "w": 1, "h": 1, "tiles": [[5, 9]], "size": "M", "sheltered": False,
         "plants": [{"id": 1, "name": "basil", "stage": "growing", "category": "leafy_herb", **HERB_LOOK,
                     "deciduous": False, "scientific_name": None}],
         "last_care": None, "open_quests": [], "open_quest_kinds": [], "new_milestone": False}
    ]
    assert payload["coins"] == 0 and payload["decorations"] == []


async def test_a_catalogue_plant_carries_its_scientific_name(client, session, plant):
    profile = await session.get(CareProfile, plant.care_profile_id)
    profile.catalogue_key = "kale"
    await session.commit()

    [farm_plant] = (await farm(client))["pots"][0]["plants"]

    assert farm_plant["scientific_name"] == "Brassica oleracea var. sabellica"


async def test_farm_shows_the_level_and_buying_leaves_experience_alone(client, session, garden):
    await give(session, 200, xp=300)

    await buy(client, "barrel")
    payload = await farm(client)

    assert {key: payload[key] for key in ("coins", "xp", "level", "level_xp", "next_level_xp")} == {
        "coins": 50, "xp": 300, "level": 2, "level_xp": 140, "next_level_xp": 243
    }


async def test_farm_with_no_areas(client, session, garden):
    await give(session, 35)

    payload = await farm(client)

    assert payload["coins"] == 35 and payload["pots"] == [] and payload["decorations"] == []
    assert payload["layout"]["yards"] == []
    assert (payload["layout"]["width"], payload["layout"]["height"]) == (40, 30)
    assert payload["layout"]["rows"] == list(build_layout([]).rows)


async def test_farm_layout_is_built_from_the_areas(client, area, other_area):
    layout = build_layout([(1, 10, 3), (2, 9, 9)])

    assert (await farm(client))["layout"] == {
        "width": 42,
        "height": 30,
        "rows": list(layout.rows),
        "yards": [
            {"area_id": 1, "name": "Balcony", "kind": "balcony", "x": 5, "y": 9, "w": 10, "h": 3},
            {"area_id": 2, "name": "Patio", "kind": "balcony", "x": 21, "y": 9, "w": 9, "h": 9},
        ],
        "cottage": {"x": 3, "y": 2, "w": 5, "h": 3, "door": [5, 5]},
        "shop": {"x": 34, "y": 2, "w": 5, "h": 3, "door": [36, 5]},
        "shed": {"x": 10, "y": 2, "w": 3, "h": 3, "door": [11, 5]},
        "greenhouse": None,
        "spawn": [5, 6],
    }


async def test_yards_follow_sort_order_then_id(client, session, area, other_area):
    session.add(Area(garden_id=1, name="Porch", width_ft=2, depth_ft=2, sun=Sun.N, rain_reaches=True, sort_order=0))
    await session.execute(update(Area).where(Area.id == area.id).values(sort_order=5))
    await session.execute(update(Area).where(Area.id == other_area.id).values(sort_order=0))
    await session.commit()

    layout = (await farm(client))["layout"]

    assert [yard["area_id"] for yard in layout["yards"]] == [2, 3, 1]
    names = {1: "Balcony", 2: "Patio", 3: "Porch"}
    assert layout["yards"] == [
        {"area_id": area_id, "name": names[area_id], "kind": "balcony", "x": yard.x, "y": yard.y, "w": yard.w, "h": yard.h}
        for area_id, yard in build_layout([(2, 9, 9), (3, 2, 2), (1, 10, 3)]).yards.items()
    ]


async def test_pot_tiles_are_offset_by_their_own_yard(client, session, pot, other_area):
    session.add(Pot(area_id=pot.area_id, x=7, y=2, size=PotSize.L, sheltered=True, created_at=DEFAULT_NOW))
    session.add(Pot(area_id=other_area.id, x=3, y=8, size=PotSize.S, created_at=DEFAULT_NOW))
    await session.commit()

    pots = (await farm(client))["pots"]

    assert [(p["id"], p["tile_x"], p["tile_y"], p["size"], p["sheltered"]) for p in pots] == [
        (1, 5, 9, "M", False),
        (2, 12, 11, "L", True),
        (3, 24, 17, "S", False),
    ]


async def test_pot_without_a_live_plant_is_still_listed(client, session, pot, other_pot, plant):
    session.add(Plant(pot_id=other_pot.id, care_profile_id=plant.care_profile_id, name="mint", stage=Stage.seedling))
    session.add(Pot(area_id=pot.area_id, x=2, y=0, size=PotSize.S, created_at=DEFAULT_NOW))
    plant.removed_at = DEFAULT_NOW
    plant.removed_reason = "died"
    await session.commit()

    pots = (await farm(client))["pots"]

    assert [p["id"] for p in pots] == [1, 2, 3]
    assert pots[0]["plants"] == [] and pots[2]["plants"] == []
    assert pots[1]["plants"] == [
        {"id": 2, "name": "mint", "stage": "seedling", "category": "leafy_herb", **HERB_LOOK, "deciduous": False,
         "scientific_name": None}
    ]


async def test_farm_does_not_sync_quests(client, session, plant):
    assert (await farm(client))["pots"][0]["open_quests"] == []
    assert await session.scalar(select(func.count()).select_from(Quest)) == 0
    assert await session.scalar(select(func.count()).select_from(WeatherDay)) == 0

    await client.get("/api/today")

    assert (await farm(client))["pots"][0]["open_quests"] == ["Water the basil", "Look in on the basil"]


async def test_open_quests_are_todays_open_ones(client, session, plant, other_pot):
    await add_quest(session, plant, QuestKind.water)
    await add_quest(session, plant, QuestKind.protect, status=QuestStatus.done)
    await add_quest(session, plant, QuestKind.bring_out, status=QuestStatus.expired)
    await add_quest(session, plant, QuestKind.look_in, day=TODAY - timedelta(days=1))
    await add_quest(session, plant, QuestKind.look_in)

    pots = (await farm(client))["pots"]

    assert pots[0]["open_quests"] == ["Water the basil", "Look in on the basil"]
    assert pots[0]["open_quest_kinds"] == ["water", "look_in"]
    assert pots[1]["open_quests"] == [] and pots[1]["open_quest_kinds"] == []


async def test_open_quests_skip_removed_plants(client, session, pot, plant):
    mint = Plant(pot_id=pot.id, care_profile_id=plant.care_profile_id, name="mint", stage=Stage.growing,
                 removed_at=DEFAULT_NOW, removed_reason="removed")
    session.add(mint)
    await session.commit()
    await add_quest(session, mint, QuestKind.protect)
    await add_quest(session, plant, QuestKind.water)

    pot_out = (await farm(client))["pots"][0]
    assert pot_out["open_quests"] == ["Water the basil"] and pot_out["open_quest_kinds"] == ["water"]


async def test_open_quests_use_the_garden_date(client, session, plant, set_now):
    await add_quest(session, plant, QuestKind.water, day=TODAY)
    await add_quest(session, plant, QuestKind.protect, day=TODAY + timedelta(days=1))
    set_now(datetime(2026, 1, 16, 3, 0, tzinfo=UTC))

    assert (await farm(client))["pots"][0]["open_quests"] == ["Water the basil"]


async def test_last_care_is_the_newest_row_of_any_action(client, session, pot, other_pot, plant):
    await add_log(session, pot, LogAction.looked_off, timedelta(hours=1))
    await add_log(session, pot, LogAction.watered, timedelta(days=2))
    await add_log(session, pot, LogAction.sheltered, timedelta(days=3))

    pots = (await farm(client))["pots"]

    assert pots[0]["last_care"] == {"action": "looked_off", "created_at": "2026-01-15T17:00:00Z"}
    assert pots[1]["last_care"] is None


async def test_last_care_breaks_a_tie_by_the_later_row(client, session, pot, other_pot):
    await add_log(session, pot, LogAction.watered, timedelta(hours=1))
    await add_log(session, pot, LogAction.soil_wet, timedelta(hours=1))
    await add_log(session, other_pot, LogAction.unsheltered, timedelta(days=9))

    pots = (await farm(client))["pots"]

    assert pots[0]["last_care"] == {"action": "soil_wet", "created_at": "2026-01-15T17:00:00Z"}
    assert pots[1]["last_care"] == {"action": "unsheltered", "created_at": "2026-01-06T18:00:00Z"}


async def test_farm_lists_the_catalogue(client, garden):
    assert (await farm(client))["catalogue"] == CATALOGUE


async def test_farm_lists_owned_decorations(client, placed_bench, owned_lantern):
    assert (await farm(client))["decorations"] == [
        {"id": 1, "item_key": "bench", "x": 10, "y": 20, "turns": 0, "lit": True},
        {"id": 2, "item_key": "lantern", "x": None, "y": None, "turns": 0, "lit": True},
    ]


@pytest.mark.parametrize("where", ["fence", "yard gate", "yard ring", "path"])
async def test_starting_the_app_returns_a_decoration_on_an_unusable_tile_to_the_shed(
    client, session, garden, area, placed_bench, where
):
    stranded = await own(session, garden, "lantern", UNUSABLE[where])

    await reconcile_every_garden(session)
    payload = await farm(client)

    assert payload["decorations"] == [
        {"id": placed_bench.id, "item_key": "bench", "x": 10, "y": 20, "turns": 0, "lit": True},
        {"id": stranded.id, "item_key": "lantern", "x": None, "y": None, "turns": 0, "lit": True},
    ]
    assert await spots(session) == [("bench", 10, 20), ("lantern", None, None)]
    assert (await farm(client))["decorations"] == payload["decorations"]


async def test_reading_the_farm_writes_nothing(client, session, garden, area, placed_bench):
    stranded = await own(session, garden, "lantern", UNUSABLE["fence"])

    payload = await farm(client)

    assert {"id": stranded.id, "item_key": "lantern", "x": UNUSABLE["fence"][0], "y": UNUSABLE["fence"][1], "turns": 0, "lit": True} in payload["decorations"]
    assert await spots(session) == [("bench", 10, 20), ("lantern", *UNUSABLE["fence"])]


async def test_starting_the_app_keeps_legal_decorations_where_they_are(client, session, garden, area, placed_bench):
    await own(session, garden, "lantern", (ONE_AREA.yards[1].x - 3, ONE_AREA.yards[1].y))

    await reconcile_every_garden(session)
    payload = await farm(client)

    assert [(d["x"], d["y"]) for d in payload["decorations"]] == [(10, 20), (2, 9)]
    assert await spots(session) == [("bench", 10, 20), ("lantern", 2, 9)]


async def test_buy_deducts_coins(client, session, garden):
    await give(session, 300)

    response = await buy(client, "lantern")

    assert response.status_code == 200
    assert response.json() == {"coins": 60, "decoration": {"id": 1, "item_key": "lantern", "x": None, "y": None, "turns": 0, "lit": True}}
    assert await coins(session) == 60 and await spots(session) == [("lantern", None, None)]
    assert (await farm(client))["coins"] == 60


async def test_buy_with_exactly_the_price(client, session, garden):
    await give(session, 520)

    response = await buy(client, "well")

    assert response.status_code == 200 and response.json()["coins"] == 0
    assert await coins(session) == 0 and await spots(session) == [("well", None, None)]


@pytest.mark.parametrize("balance", [0, 239])
async def test_buy_without_coins(client, session, garden, balance):
    await give(session, balance)

    response = await buy(client, "lantern")

    assert response.status_code == 409 and response.json() == NOT_ENOUGH
    assert await coins(session) == balance and await spots(session) == []


async def test_buy_above_the_level_is_refused_calmly(client, session, garden):
    await give(session, 1000, xp=LEVEL_FOUR_XP - 1)

    response = await buy(client, "well")

    assert response.status_code == 409 and response.json() == {"detail": "Unlocks at level 4."}
    assert await coins(session) == 1000 and await spots(session) == []


async def test_buy_once_the_level_is_reached(client, session, garden):
    await give(session, 1000, xp=LEVEL_FOUR_XP)

    response = await buy(client, "well")

    assert response.status_code == 200 and response.json()["coins"] == 480


async def test_an_owned_item_above_the_level_can_still_be_placed(client, session, owned_lantern):
    response = await place(client, owned_lantern, FREE)

    assert response.status_code == 200 and (await farm(client))["level"] == 1


@pytest.mark.parametrize("item_key", NEW_ITEMS)
async def test_each_new_decoration_is_bought_at_its_level(client, session, garden, item_key):
    item = ITEMS[item_key]
    await give(session, item.price, sum(level_need(level) for level in range(1, item.level)))

    response = await buy(client, item_key)

    assert response.status_code == 200 and await coins(session) == 0
    assert await spots(session) == [(item_key, None, None)]


@pytest.mark.parametrize("item_key", NEW_ITEMS)
async def test_each_new_decoration_waits_for_its_level(client, session, garden, item_key):
    item = ITEMS[item_key]
    await give(session, item.price, sum(level_need(level) for level in range(1, item.level - 1)))

    response = await buy(client, item_key)

    assert response.status_code == 409 and response.json() == {"detail": f"Unlocks at level {item.level}."}


@pytest.mark.parametrize("item_key", SEASONAL)
async def test_each_seasonal_piece_is_sold_in_its_season(client, session, garden, set_now, item_key):
    item = ITEMS[item_key]
    set_now(MID_SEASON[item.season])
    await give(session, item.price)

    response = await buy(client, item_key)

    assert response.status_code == 200 and await coins(session) == 0
    assert await spots(session) == [(item_key, None, None)]


@pytest.mark.parametrize("item_key", SEASONAL)
async def test_each_seasonal_piece_is_refused_calmly_out_of_season(client, session, garden, set_now, item_key):
    item = ITEMS[item_key]
    set_now(MID_SEASON[next(season for season in Season if season != item.season)])
    await give(session, 1000)

    response = await buy(client, item_key)

    assert response.status_code == 409
    assert response.json() == {"detail": f"{item.name} comes back to the shop in {item.season}."}
    assert await coins(session) == 1000 and await spots(session) == []


async def test_the_shelf_follows_the_gardens_hemisphere(client, session, garden):
    await session.execute(update(Garden).values(latitude=-34.0))
    await give(session, 1000)

    assert (await buy(client, "hammock")).status_code == 200
    assert (await buy(client, "brazier")).status_code == 409


async def test_the_shelf_turns_on_the_gardens_local_date(client, session, garden, set_now):
    set_now(datetime(2026, 9, 1, 3, tzinfo=UTC))
    await give(session, 1000)

    assert (await buy(client, "deck_chair")).status_code == 200
    assert (await buy(client, "pumpkin_stack")).status_code == 409


async def test_an_owned_seasonal_piece_is_placed_and_stored_in_any_season(client, session, garden):
    pumpkins = await own(session, garden, "pumpkin_stack")

    assert (await place(client, pumpkins, FREE)).status_code == 200
    assert (await store(client, pumpkins)).status_code == 200
    assert await spots(session) == [("pumpkin_stack", None, None)]


async def test_buy_unknown_item(client, session, garden):
    await give(session, 100)

    response = await buy(client, "rocket")

    assert response.status_code == 404 and response.json() == {"detail": "Item not found."}
    assert await coins(session) == 100 and await spots(session) == []


async def test_two_buys_at_once_with_coins_for_one(client, session, garden):
    await give(session, 500)

    async with asyncio.timeout(10):
        responses = await asyncio.gather(buy(client, "bench"), buy(client, "bench"))

    assert sorted(response.status_code for response in responses) == [200, 409]
    assert await coins(session) == 120 and await spots(session) == [("bench", None, None)]


async def test_place_on_free_grass(client, session, owned_lantern):
    response = await place(client, owned_lantern, FREE)

    assert response.status_code == 200
    assert response.json() == {"id": 1, "item_key": "lantern", "x": 10, "y": 20, "turns": 0, "lit": True}
    assert await spots(session) == [("lantern", 10, 20)]
    assert (await farm(client))["decorations"] == [response.json()]


async def test_place_on_taken_tile(client, session, owned_lantern, placed_bench):
    response = await place(client, owned_lantern, FREE)

    assert response.status_code == 409 and response.json() == TAKEN
    assert await spots(session) == [("lantern", None, None), ("bench", 10, 20)]


async def test_place_moves_a_placed_decoration(client, session, placed_bench, owned_lantern):
    moved = await place(client, placed_bench, (11, 20))
    onto_old_tile = await place(client, owned_lantern, FREE)

    assert moved.status_code == 200 and onto_old_tile.status_code == 200
    assert await spots(session) == [("bench", 11, 20), ("lantern", 10, 20)]


async def test_place_on_its_own_tile_again(client, session, placed_bench):
    response = await place(client, placed_bench, FREE)

    assert response.status_code == 200 and await spots(session) == [("bench", 10, 20)]


@pytest.mark.parametrize("spot", UNUSABLE.values(), ids=UNUSABLE.keys())
async def test_place_on_an_unusable_tile(client, session, area, owned_lantern, spot):
    response = await place(client, owned_lantern, spot)

    assert response.status_code == 409 and response.json() == TAKEN
    assert await spots(session) == [("lantern", None, None)]


async def test_place_next_to_the_fence(client, session, area, owned_lantern):
    yard = ONE_AREA.yards[1]

    response = await place(client, owned_lantern, (yard.x - 3, yard.y))

    assert response.status_code == 200 and await spots(session) == [("lantern", 2, 9)]


async def test_a_pond_takes_two_by_two_free_grass(client, session, garden):
    pond = await own(session, garden, "pond")

    response = await place(client, pond, FREE)

    assert response.status_code == 200 and await spots(session) == [("pond", 10, 20)]


@pytest.mark.parametrize(
    "spot",
    [(ONE_AREA.yards[1].x - 3, ONE_AREA.yards[1].y), (ONE_AREA.width - 3, 20), (10, ONE_AREA.height - 3)],
    ids=["over the fence", "into the right border", "into the bottom border"],
)
async def test_a_pond_is_refused_where_part_of_it_does_not_fit(client, session, garden, area, spot):
    pond = await own(session, garden, "pond")

    response = await place(client, pond, spot)

    assert response.status_code == 409 and response.json() == TAKEN
    assert await spots(session) == [("pond", None, None)]


@pytest.mark.parametrize("spot", [(9, 19), (9, 20), (10, 19)])
async def test_a_pond_is_refused_over_another_decoration(client, session, garden, placed_bench, spot):
    pond = await own(session, garden, "pond")

    response = await place(client, pond, spot)

    assert response.status_code == 409 and await spots(session) == [("bench", 10, 20), ("pond", None, None)]


@pytest.mark.parametrize("spot", [(10, 20), (11, 20), (10, 21), (11, 21)])
async def test_nothing_is_placed_on_any_tile_of_a_pond(client, session, garden, owned_lantern, spot):
    await own(session, garden, "pond", FREE)

    response = await place(client, owned_lantern, spot)

    assert response.status_code == 409 and response.json() == TAKEN


async def test_a_pond_moves_onto_its_own_tiles(client, session, garden):
    pond = await own(session, garden, "pond", FREE)

    response = await place(client, pond, (11, 21))

    assert response.status_code == 200 and await spots(session) == [("pond", 11, 21)]


async def test_a_turned_hammock_stands_one_tile_wide_and_two_deep(client, session, garden):
    hammock = await own(session, garden, "hammock")
    lantern = await own(session, garden, "lantern")

    response = await place(client, hammock, FREE, turns=1)

    assert response.status_code == 200 and response.json()["turns"] == 1
    assert (await place(client, lantern, (10, 21))).status_code == 409
    assert (await place(client, lantern, (11, 20))).status_code == 200
    assert (await farm(client))["decorations"][0] == {"id": hammock.id, "item_key": "hammock", "x": 10, "y": 20, "turns": 1, "lit": True}


async def test_a_placed_decoration_turns_where_it_stands(client, session, garden):
    hammock = await own(session, garden, "hammock", FREE)

    response = await place(client, hammock, FREE, turns=2)

    assert response.status_code == 200 and await turns(session) == [2]


async def test_a_turn_onto_a_taken_tile_is_refused_and_keeps_the_old_turn(client, session, garden):
    hammock = await own(session, garden, "hammock", FREE)
    await own(session, garden, "lantern", (10, 21))

    response = await place(client, hammock, FREE, turns=3)

    assert response.status_code == 409 and response.json() == TAKEN
    assert await turns(session) == [0, 0] and await spots(session) == [("hammock", 10, 20), ("lantern", 10, 21)]


@pytest.mark.parametrize("bad", [-1, 4])
async def test_a_turn_is_a_quarter_turn_from_zero_to_three(client, session, garden, bad):
    hammock = await own(session, garden, "hammock")

    response = await place(client, hammock, FREE, turns=bad)

    assert response.status_code == 422 and await spots(session) == [("hammock", None, None)]


async def test_a_turn_is_kept_in_the_shed(client, session, garden):
    hammock = await own(session, garden, "hammock", FREE, turns=1)

    await store(client, hammock)

    assert await turns(session) == [1]


async def test_starting_the_app_checks_the_turned_footprint(client, session, garden, area):
    await own(session, garden, "hammock", (10, ONE_AREA.height - 3), turns=1)
    await own(session, garden, "hammock", (12, ONE_AREA.height - 3))

    await reconcile_every_garden(session)

    assert await spots(session) == [("hammock", None, None), ("hammock", 12, ONE_AREA.height - 3)]


async def test_starting_the_app_returns_a_pond_that_no_longer_fits(client, session, garden, area):
    yard = ONE_AREA.yards[1]
    await own(session, garden, "pond", (yard.x - 3, yard.y))
    await own(session, garden, "pond", FREE)

    await reconcile_every_garden(session)

    assert await spots(session) == [("pond", None, None), ("pond", 10, 20)]


async def test_two_decorations_placed_on_one_tile_at_once(client, session, garden, owned_lantern):
    bench = await own(session, garden, "bench")

    async with asyncio.timeout(10):
        responses = await asyncio.gather(place(client, owned_lantern, FREE), place(client, bench, FREE))

    assert sorted(response.status_code for response in responses) == [200, 409]
    assert sorted(spot[1:] != (None, None) for spot in await spots(session)) == [False, True]


async def test_place_and_store_unknown_decoration(client, garden):
    placed = await client.post("/api/farm/decorations/99/place", json={"x": 10, "y": 20})
    stored = await client.post("/api/farm/decorations/99/store")

    assert placed.status_code == 404 and placed.json() == NO_DECORATION
    assert stored.status_code == 404 and stored.json() == NO_DECORATION


async def test_store_returns_to_shed(client, session, placed_bench):
    response = await store(client, placed_bench)

    assert response.status_code == 200
    assert response.json() == {"id": 1, "item_key": "bench", "x": None, "y": None, "turns": 0, "lit": True}
    assert await spots(session) == [("bench", None, None)]


async def test_store_frees_the_tile(client, session, placed_bench, owned_lantern):
    await store(client, placed_bench)

    assert (await place(client, owned_lantern, FREE)).status_code == 200
    assert await spots(session) == [("bench", None, None), ("lantern", 10, 20)]


async def test_store_an_unplaced_decoration(client, session, owned_lantern):
    response = await store(client, owned_lantern)

    assert response.status_code == 200 and await spots(session) == [("lantern", None, None)]


async def test_decoration_returns_to_shed_when_yard_grows_over_it(client, session, area, placed_bench_below_yard):
    await client.patch(f"/api/areas/{area.id}", json={"depth_ft": 12})
    await session.refresh(placed_bench_below_yard)
    assert placed_bench_below_yard.x is None and placed_bench_below_yard.y is None


async def test_decorations_clear_of_a_changed_area_stay(client, session, garden, area, placed_bench_below_yard):
    await own(session, garden, "lantern", (30, 25))

    response = await client.patch(f"/api/areas/{area.id}", json={"depth_ft": 12})

    assert response.status_code == 200
    assert await spots(session) == [("bench", None, None), ("lantern", 30, 25)]


async def test_area_update_without_a_size_change_keeps_decorations(client, session, area, placed_bench_below_yard):
    response = await client.patch(f"/api/areas/{area.id}", json={"name": "Deck"})

    assert response.status_code == 200 and await spots(session) == [("bench", 5, 15)]


async def test_refused_area_update_keeps_decorations(client, session, area, other_pot, placed_bench_below_yard):
    response = await client.patch(f"/api/areas/{area.id}", json={"width_ft": 1, "depth_ft": 12})

    assert response.status_code == 409 and await spots(session) == [("bench", 5, 15)]


async def test_decoration_returns_to_shed_when_a_new_yard_covers_it(client, session, garden):
    await own(session, garden, "bench", (4, 8))
    await own(session, garden, "lantern", (3, 7))
    await own(session, garden, "barrel", FREE)

    response = await client.post(
        "/api/areas", json={"name": "Balcony", "width_ft": 10, "depth_ft": 3, "sun": "SE", "rain_reaches": True}
    )

    assert response.status_code == 201
    assert await spots(session) == [("bench", None, None), ("lantern", None, None), ("barrel", 10, 20)]


async def test_decoration_returns_to_shed_when_a_deleted_area_shifts_the_next_yard(
    client, session, garden, area, other_area
):
    await own(session, garden, "bench", (10, 14))
    await own(session, garden, "lantern", (30, 20))

    response = await client.delete(f"/api/areas/{area.id}")

    assert response.status_code == 204
    assert await spots(session) == [("bench", None, None), ("lantern", 30, 20)]


async def test_decoration_returns_to_shed_when_the_map_shrinks(client, session, garden, area):
    await session.execute(update(Area).values(width_ft=30, depth_ft=20))
    await session.commit()
    await own(session, garden, "bench", (41, 20))
    await own(session, garden, "lantern", (10, 33))
    await own(session, garden, "barrel", (39, 20))

    response = await client.patch(f"/api/areas/{area.id}", json={"width_ft": 10, "depth_ft": 3})

    assert response.status_code == 200
    assert await spots(session) == [("bench", None, None), ("lantern", None, None), ("barrel", None, None)]


async def test_farm_lists_every_plot_of_land_with_its_place(client, garden):
    listed = (await farm(client))["land"]
    meadow = build_layout([]).land["east_meadow"]

    assert [(plot["key"], plot["name"], plot["price"], plot["level"], plot["owned"]) for plot in listed] == [
        (plot.key, plot.name, plot.price, plot.level, False) for plot in LAND
    ]
    assert listed[0]["rect"] == {"x": 38, "y": 2, "w": 12, "h": 26} and listed[0]["stake"] == list(meadow.stake)
    assert listed[0]["gap"] == {"x": 38, "y": 5, "w": 2, "h": 3} and listed[0]["features"] == []
    assert {kind for _, _, kind in listed[2]["features"]} == {"b", "k"}


async def test_buying_land_takes_its_price_and_grows_the_map(client, session, garden):
    await give(session, 1000, LEVEL_SIXTEEN_XP)

    response = await buy_land(client, "east_meadow")
    payload = await farm(client)

    assert response.status_code == 200 and response.json() == {"coins": 1000 - LAND[0].price, "key": "east_meadow"}
    assert payload["coins"] == 1000 - LAND[0].price and payload["xp"] == LEVEL_SIXTEEN_XP
    assert payload["layout"]["rows"] == list(build_layout([], {"east_meadow"}).rows)
    assert (payload["layout"]["width"], payload["layout"]["height"]) == (52, 30)
    assert [(plot["owned"], plot["stake"] is None) for plot in payload["land"]] == [(True, True), (False, False), (False, False)]
    assert await session.scalar(select(LandPlot.bought_at)) == DEFAULT_NOW


async def test_buying_land_below_its_level_is_refused_calmly(client, session, garden):
    await give(session, 10_000, LEVEL_SIXTEEN_XP - 1)

    response = await buy_land(client, "brook_clearing")

    assert response.status_code == 409 and response.json() == {"detail": "Unlocks at level 16."}
    assert await coins(session) == 10_000 and await land(session) == []


async def test_buying_land_without_enough_coins(client, session, garden):
    await give(session, LAND[0].price - 1, LEVEL_SIXTEEN_XP)

    response = await buy_land(client, "east_meadow")

    assert response.status_code == 409 and response.json() == NOT_ENOUGH
    assert await coins(session) == LAND[0].price - 1 and await land(session) == []


async def test_buying_land_already_owned(client, session, garden):
    await give(session, 10_000, LEVEL_SIXTEEN_XP)
    await buy_land(client, "east_meadow")

    response = await buy_land(client, "east_meadow")

    assert response.status_code == 409 and response.json() == {"detail": "East Meadow is already yours."}
    assert await coins(session) == 10_000 - LAND[0].price and await land(session) == ["east_meadow"]


async def test_buying_unknown_land(client, session, garden):
    await give(session, 10_000, LEVEL_SIXTEEN_XP)

    response = await buy_land(client, "moon")

    assert response.status_code == 404 and response.json() == {"detail": "Land not found."}
    assert await coins(session) == 10_000


async def test_two_purchases_of_one_plot_at_once_take_the_coins_once(client, session, garden):
    await give(session, 10_000, LEVEL_SIXTEEN_XP)

    async with asyncio.timeout(10):
        responses = await asyncio.gather(buy_land(client, "east_meadow"), buy_land(client, "east_meadow"))

    assert sorted(response.status_code for response in responses) == [200, 409]
    assert await coins(session) == 10_000 - LAND[0].price and await land(session) == ["east_meadow"]


async def test_land_for_sale_and_its_stake_take_no_decoration(client, session, garden, owned_lantern):
    stake = build_layout([]).land["east_meadow"].stake

    for spot in (ON_THE_MEADOW, stake):
        response = await place(client, owned_lantern, spot)
        assert response.status_code == 409 and response.json() == TAKEN
    assert await spots(session) == [("lantern", None, None)]


async def test_a_decoration_on_bought_land_stays_through_a_restart(client, session, garden, owned_lantern):
    await give(session, 10_000, LEVEL_SIXTEEN_XP)
    await buy_land(client, "east_meadow")
    stake = build_layout([]).land["east_meadow"].stake
    bench = await own(session, garden, "bench")

    placed = [await place(client, owned_lantern, ON_THE_MEADOW), await place(client, bench, stake)]
    for decoration in (owned_lantern, bench):
        await session.refresh(decoration)
    await reconcile_every_garden(session)

    assert [response.status_code for response in placed] == [200, 200]
    assert await spots(session) == [("lantern", *ON_THE_MEADOW), ("bench", *stake)]
    assert [(d["x"], d["y"]) for d in (await farm(client))["decorations"]] == [ON_THE_MEADOW, stake]


async def switch(client, decoration_id: int, body):
    return await client.patch(f"/api/farm/decorations/{decoration_id}", json=body)


async def test_a_lamp_switches_off_and_on_and_the_farm_keeps_it(client, session, garden):
    lamp = await own(session, garden, "lamp_post", FREE)

    off = await switch(client, lamp.id, {"lit": False})

    assert off.status_code == 200
    assert off.json() == {"id": lamp.id, "item_key": "lamp_post", "x": 10, "y": 20, "turns": 0, "lit": False}
    assert (await farm(client))["decorations"][0]["lit"] is False
    assert (await switch(client, lamp.id, {"lit": True})).json()["lit"] is True


@pytest.mark.parametrize("body", [{}, {"lit": "no"}, {"lit": 0}, {"lit": None}, {"lit": False, "x": 1}])
async def test_a_lamp_switch_takes_only_a_true_or_false(client, session, garden, body):
    lamp = await own(session, garden, "lantern", FREE)

    response = await switch(client, lamp.id, body)

    assert response.status_code == 422
    assert await session.scalar(select(OwnedDecoration.lit).execution_options(populate_existing=True)) is True


async def test_only_a_lamp_switches(client, placed_bench):
    response = await switch(client, placed_bench.id, {"lit": False})

    assert response.status_code == 409 and response.json() == {"detail": "Only a lamp switches on and off."}


async def test_switching_an_unknown_lamp(client, garden):
    response = await switch(client, 99, {"lit": False})

    assert response.status_code == 404 and response.json() == NO_DECORATION
