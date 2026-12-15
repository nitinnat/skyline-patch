import pytest
from sqlalchemy import update

from app.catalogue import service
from app.catalogue.schemas import default_look
from app.catalogue.service import Catalogue
from app.garden.schemas import PlantLook
from app.models import Area, AreaKind, CareProfile, Category, Garden, Outfit, Plant
from tests.fakes import HERB_LOOK, validate_entries

TULSI_LOOK = {"leaf": "oval", "leaf_color": "#4a7f3a", "leaf_size": 0.8, "height_in": 24, "spread_in": 18,
              "density": 0.8, "flower_shape": "spike", "flower_color": "#b48ac9", "fruit_shape": "none"}
TULSI = {"key": "tulsi", "name": "Tulsi", "scientific_name": "Ocimum tenuiflorum", "category": "leafy_herb",
         "water_interval_days": 2, "min_temp_f": 50, "max_temp_f": 100, "max_wind_mph": 25, "light": "full_sun",
         "notes": "Pinch the flower spikes.", "model": "tulsi", "form": "bushy_herb", "look": TULSI_LOOK}
FERN_LOOK = {"leaf": "frond", "leaf_color": "#3f7a3a", "leaf_size": 1.2, "height_in": 20, "spread_in": 24,
             "density": 0.9, "flower_shape": "none", "fruit_shape": "none"}
STORED = {"model": "basil", "form": "fern", "look": FERN_LOOK, "light": "shade", "notes": "A stored copy."}


def full(look: dict) -> dict:
    return {"flower_color": None, "fruit_color": None, "fruit_unripe_color": None, "fruit_size": None, "fruit_length_in": None, **look}


def shown(entry: dict) -> dict:
    return {key: entry[key] for key in ["model", "form", "light", "notes"]} | {"look": full(entry["look"])}


def picked(source: dict) -> dict:
    return {key: source[key] for key in ["model", "form", "look", "light", "notes"]}


@pytest.fixture
def use_catalogue(monkeypatch):
    def use(*entries: dict) -> None:
        monkeypatch.setattr(service, "catalogue", lambda: Catalogue(validate_entries(list(entries))))

    return use


async def store(session, **columns) -> None:
    await session.execute(update(CareProfile).values(**columns))
    await session.commit()


async def everywhere(client) -> list[dict]:
    return [
        (await client.get("/api/garden")).json()["areas"][0]["pots"][0]["plants"][0]["profile"],
        (await client.get("/api/today")).json()["areas"][0]["pots"][0]["plants"][0],
        (await client.get("/api/farm")).json()["pots"][0]["plants"][0],
    ]


async def test_a_profile_without_a_catalogue_link_shows_its_category_default(client, plant):
    profile = (await client.get("/api/garden")).json()["areas"][0]["pots"][0]["plants"][0]["profile"]
    assert {key: profile[key] for key in HERB_LOOK} == HERB_LOOK


async def test_a_linked_profile_shows_the_catalogue_not_its_stored_copy(client, session, plant, use_catalogue):
    use_catalogue(TULSI)
    await store(session, catalogue_key="tulsi", needs_review=True, **STORED)

    shown_everywhere = await everywhere(client)

    assert [picked(view) for view in shown_everywhere] == [shown(TULSI)] * 3
    assert all(view["catalogue_key"] == "tulsi" and view["estimated"] is True for view in shown_everywhere)


async def test_changing_a_catalogue_entry_changes_what_a_linked_profile_shows(client, session, plant, use_catalogue):
    use_catalogue(TULSI)
    await store(session, catalogue_key="tulsi")
    before = picked((await everywhere(client))[0])

    changed = {**TULSI, "model": None, "form": "flower_spike", "light": "part_sun", "notes": "",
               "look": {**TULSI_LOOK, "flower_color": "#ffffff"}}
    use_catalogue(changed)

    assert before == shown(TULSI)
    assert [picked(view) for view in await everywhere(client)] == [shown(changed)] * 3


async def test_an_unlinked_profile_shows_its_stored_estimate(client, session, plant):
    await store(session, **STORED)

    assert [picked(view) for view in await everywhere(client)] == [shown(STORED)] * 3


async def test_a_link_to_an_entry_that_is_gone_falls_back_to_the_stored_look(client, session, plant, use_catalogue):
    use_catalogue(TULSI)
    await store(session, catalogue_key="holy-basil", **STORED)

    assert picked((await everywhere(client))[0]) == shown(STORED)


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


def test_a_plants_look_is_its_catalogue_look_then_its_stored_look_then_its_category_default(use_catalogue):
    def look_of(**profile) -> object:
        return PlantLook.model_validate(Plant(care_profile=CareProfile(needs_review=False, **profile))).look

    use_catalogue(TULSI)

    assert look_of(category=Category.leafy_herb, catalogue_key="tulsi", look=FERN_LOOK).model_dump(exclude_none=True) == TULSI_LOOK
    assert look_of(category=Category.leafy_herb, catalogue_key=None, look=FERN_LOOK).model_dump(exclude_none=True) == FERN_LOOK
    assert look_of(category=Category.succulent, catalogue_key=None, look=None) == default_look(Category.succulent)[1]
