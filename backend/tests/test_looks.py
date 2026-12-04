import pytest
from sqlalchemy import update

from app.catalogue import look_for
from app.catalogue.schemas import default_look
from app.catalogue.service import missing_columns, validate_entries
from app.models import Area, AreaKind, CareProfile, Category, Garden, Outfit
from tests.fakes import HERB_LOOK

TULSI_LOOK = {"leaf": "oval", "leaf_color": "#4a7f3a", "leaf_size": 0.8, "height_in": 24, "spread_in": 18,
              "density": 0.8, "flower_shape": "spike", "flower_color": "#b48ac9", "fruit_shape": "none"}
TULSI = {"catalogue_key": "tulsi", "model": "tulsi", "form": "bushy_herb", "light": "full_sun",
         "notes": "Pinch the flower spikes to keep the leaves coming."}


def shown(look: dict) -> dict:
    return {"flower_color": None, "fruit_color": None, "fruit_unripe_color": None, "fruit_size": None, **look}


@pytest.fixture
async def tulsi_profile(session, plant):
    await session.execute(update(CareProfile).values(look=TULSI_LOOK, needs_review=True, **TULSI))
    await session.commit()


def picked(source: dict) -> dict:
    return {key: source[key] for key in HERB_LOOK}


async def test_a_profile_without_a_catalogue_link_shows_its_category_default(client, plant):
    profile = (await client.get("/api/garden")).json()["areas"][0]["pots"][0]["plants"][0]["profile"]
    assert picked(profile) == HERB_LOOK


async def test_a_linked_profile_shows_its_own_look_everywhere(client, tulsi_profile):
    expected = {**TULSI, "look": shown(TULSI_LOOK), "estimated": True}

    garden = (await client.get("/api/garden")).json()["areas"][0]["pots"][0]["plants"][0]["profile"]
    today = (await client.get("/api/today")).json()["areas"][0]["pots"][0]["plants"][0]
    farm = (await client.get("/api/farm")).json()["pots"][0]["plants"][0]
    profile = (await client.get("/api/care-profiles/1")).json()

    assert picked(garden) == picked(today) == picked(farm) == picked(profile) == expected
    assert today["needs_review"] is True and today["category"] == farm["category"] == "leafy_herb"


async def test_the_default_follows_an_edited_category(client, session, plant):
    await client.patch("/api/care-profiles/1", json={"category": "succulent"})

    plant_today = (await client.get("/api/today")).json()["areas"][0]["pots"][0]["plants"][0]
    assert plant_today["form"] == "rosette_succulent" and plant_today["look"]["leaf"] == "succulent"


async def test_farm_yards_carry_the_area_name_and_kind(client, session, garden, area, pot):
    session.add(Area(garden_id=garden.id, name="Herb bed", width_ft=4, depth_ft=2, sun=area.sun, rain_reaches=True,
                     sort_order=1, kind=AreaKind.bed))
    await session.commit()

    yards = (await client.get("/api/farm")).json()["layout"]["yards"]

    assert [(yard["area_id"], yard["name"], yard["kind"]) for yard in yards] == [
        (area.id, "Balcony", "balcony"), (2, "Herb bed", "bed")
    ]


async def test_farm_carries_the_hero_outfit_and_beard(client, session, garden):
    payload = (await client.get("/api/farm")).json()
    assert (payload["outfit"], payload["beard"]) == ("everyday", True)

    await session.execute(update(Garden).values(outfit=Outfit.gardening, beard=False))
    await session.commit()

    payload = (await client.get("/api/farm")).json()
    assert (payload["outfit"], payload["beard"]) == ("gardening", False)


def test_missing_columns_fills_only_empty_columns():
    [tulsi] = validate_entries([{**{k: v for k, v in TULSI.items() if k != "catalogue_key"}, "key": "tulsi", "name": "Tulsi", "scientific_name": "Ocimum tenuiflorum",
                                 "category": "leafy_herb", "water_interval_days": 2, "min_temp_f": 50, "max_temp_f": 100,
                                 "max_wind_mph": 25, "look": TULSI_LOOK}])
    empty = dict.fromkeys(["catalogue_key", "model", "form", "look", "light", "notes"])

    assert missing_columns(empty, tulsi) == {**TULSI, "look": TULSI_LOOK}
    filled = missing_columns({**empty, "notes": "Mine.", "light": "shade"}, tulsi)
    assert filled == {"catalogue_key": "tulsi", "model": "tulsi", "form": "bushy_herb", "look": TULSI_LOOK}
    assert missing_columns(dict.fromkeys(empty, "x"), tulsi) == {}


def test_look_for_a_profile_is_its_stored_look_or_its_category_default():
    stored = CareProfile(category=Category.leafy_herb, look=TULSI_LOOK)
    bare = CareProfile(category=Category.succulent, look=None)

    assert look_for(stored).model_dump(exclude_none=True) == TULSI_LOOK
    assert look_for(bare) == default_look(Category.succulent)[1]
