import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.catalogue import match_name
from app.dev.seed import GardenExists, seed
from app.models import Area, CareLog, CareProfile, Category, Garden, Plant, Pot, Quest, Stage, Sun
from app.profiles.generator import ProfileData, species_key
from tests.conftest import DEFAULT_NOW

TABLES = [Garden, Area, Pot, Plant, CareProfile, Quest, CareLog]


@pytest.fixture
async def seeded(session):
    await seed(session, DEFAULT_NOW)
    await session.commit()


async def areas(session) -> list[Area]:
    loaded = selectinload(Area.pots).selectinload(Pot.plants).selectinload(Plant.care_profile)
    return list(await session.scalars(select(Area).options(loaded).order_by(Area.sort_order)))


async def counts(session) -> list[int]:
    return [await session.scalar(select(func.count()).select_from(table)) for table in TABLES]


async def test_demo_garden(session, seeded):
    garden = (await session.scalars(select(Garden))).one()

    assert (garden.name, garden.latitude, garden.longitude, garden.timezone, garden.coins) == (
        "Demo garden",
        40.0,
        -100.0,
        "America/Chicago",
        0,
    )


async def test_two_balconies(session, seeded):
    assert [
        (area.garden_id, area.name, area.width_ft, area.depth_ft, area.sun, area.rain_reaches, area.sort_order)
        for area in await areas(session)
    ] == [(1, "East balcony", 10, 3, Sun.SE, False, 0), (1, "West balcony", 9, 9, Sun.SW, True, 1)]


async def test_six_pots_inside_their_areas_one_to_a_cell(session, seeded):
    cells = [(area.id, pot.x, pot.y) for area in await areas(session) for pot in area.pots]

    assert len(cells) == len(set(cells)) == 6
    for area in await areas(session):
        assert area.pots
        assert all(0 <= pot.x < area.width_ft and 0 <= pot.y < area.depth_ft for pot in area.pots)


async def test_pots_are_created_at_the_time_passed_in(session, seeded):
    assert set(await session.scalars(select(Pot.created_at))) == {DEFAULT_NOW}


async def test_seven_plants_cover_every_category_and_stage(session, seeded):
    plants = [plant for area in await areas(session) for pot in area.pots for plant in pot.plants]

    assert len(plants) == 7
    assert {plant.care_profile.category for plant in plants} == set(Category)
    assert {plant.stage for plant in plants} == set(Stage)
    assert all(plant.removed_at is None for plant in plants)


async def test_one_reviewed_profile_per_species(session, seeded):
    plants = [plant for area in await areas(session) for pot in area.pots for plant in pot.plants]
    profiles = list(await session.scalars(select(CareProfile)))

    assert len(profiles) == 7
    assert sorted(profile.species_key for profile in profiles) == sorted({species_key(plant.name) for plant in plants})
    assert all(plant.care_profile.species_key == species_key(plant.name) for plant in plants)
    assert not any(profile.needs_review for profile in profiles)


async def test_profiles_are_linked_to_the_catalogue_where_the_names_match(session, seeded):
    links = dict((await session.execute(select(CareProfile.species_key, CareProfile.catalogue_key))).all())

    assert links == {key: getattr(match_name(key), "key", None) for key in links}
    assert (links["basil"], links["aloe"], links["mint"]) == ("basil", "aloe-vera", "mint")


async def test_profile_numbers_are_within_the_limits_setup_accepts(session, seeded):
    profiles = list(await session.scalars(select(CareProfile)))

    assert profiles
    for profile in profiles:
        ProfileData.model_validate(profile, from_attributes=True)


async def test_second_run_refuses_and_changes_nothing(session, seeded):
    before = await counts(session)

    with pytest.raises(GardenExists, match="A garden already exists. Nothing was seeded."):
        await seed(session, DEFAULT_NOW)

    assert await counts(session) == before == [1, 2, 6, 7, 7, 0, 0]


async def test_refuses_when_another_garden_exists(session, garden):
    with pytest.raises(GardenExists):
        await seed(session, DEFAULT_NOW)

    assert await counts(session) == [1, 0, 0, 0, 0, 0, 0]


async def test_seeded_garden_gets_a_water_quest_for_every_pot_and_one_look_in(client, seeded):
    quests = (await client.get("/api/today")).json()["quests"]

    assert sorted(quest["pot_id"] for quest in quests if quest["kind"] == "water") == [1, 2, 3, 4, 5, 6]
    assert [quest["kind"] for quest in quests if quest["kind"] != "water"] == ["look_in"]
