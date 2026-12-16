from datetime import timedelta

import pytest
from sqlalchemy import select

from app.hive.models import Hive, HoneyJar
from app.hive.service import HOLDS, flying, made
from app.hive.varieties import NOTES, Variety, bloom_variety, variety_of
from app.models import AreaKind, CareProfile, Category, Garden, OwnedDecoration, Plant, Stage, WeatherDay
from app.weather.client import DayWeather
from tests.conftest import DEFAULT_NOW

TODAY = DEFAULT_NOW.date()


def day(high: float, rain: float = 0) -> DayWeather:
    return DayWeather(TODAY, high - 15, high, rain, 5)


@pytest.mark.parametrize(
    ("high", "rain", "flies"),
    [(54, 0, True), (53.9, 0, False), (75, 0.25, True), (75, 0.26, False), (40, 0.5, False)],
)
def test_bees_fly_from_54_f_and_sit_out_a_wet_day(high, rain, flies):
    assert flying(day(high, rain)) is flies


def test_each_bloom_adds_a_tenth_of_a_jar_up_to_a_jar_a_day():
    assert [made(n) for n in (0, 1, 4, 10, 30)] == [0, 0.1, 0.4, 1, 1]


async def weather(session, garden, days: dict[int, tuple[float, float]]) -> None:
    for back, (high, rain) in days.items():
        session.add(WeatherDay(garden_id=garden.id, day=TODAY - timedelta(days=back), temp_min_f=high - 15,
                               temp_max_f=high, precip_in=rain, wind_gust_mph=5, fetched_at=DEFAULT_NOW))
    await session.commit()


@pytest.fixture
async def hive(session, garden):
    session.add(OwnedDecoration(garden_id=garden.id, item_key="beehive", x=10, y=20))
    await session.commit()


@pytest.fixture
async def blooming(session, plant):
    plant.stage = Stage.blooming
    await session.commit()


async def started(session, garden, back: int) -> None:
    session.add(Hive(garden_id=garden.id, since=TODAY - timedelta(days=back)))
    await session.commit()


async def test_no_hive_until_one_is_placed(client, session, garden):
    session.add(OwnedDecoration(garden_id=garden.id, item_key="beehive"))
    await session.commit()

    assert (await client.get("/api/farm/hive")).status_code == 404
    assert (await client.post("/api/farm/hive/collect")).status_code == 404


async def test_a_new_hive_starts_empty_today(client, session, garden, hive, blooming):
    await weather(session, garden, {1: (70, 0), 0: (70, 0)})

    read = (await client.get("/api/farm/hive")).json()

    assert read == {"honey": 0, "holds": HOLDS, "jars": 0, "blooms": 1, "daily": 0.1, "flying_today": True,
                    "flight_f": 54, "source": "https://extension.umaine.edu/ipm/?p=15134", "blend": {},
                    "variety": {"key": "wildflower", **vars(NOTES[Variety.wildflower])}}
    assert await session.scalar(select(Hive.since)) == TODAY


async def test_honey_builds_on_the_flying_days_only_and_once(client, session, garden, hive, blooming):
    await started(session, garden, 4)
    await weather(session, garden, {4: (70, 0), 3: (45, 0), 2: (70, 1.0), 1: (60, 0.1), 0: (40, 0)})

    first = (await client.get("/api/farm/hive")).json()
    again = (await client.get("/api/farm/hive")).json()

    assert first["honey"] == pytest.approx(0.2) and again["honey"] == pytest.approx(0.2)
    assert first["flying_today"] is False
    assert await session.scalar(select(Hive.since)) == TODAY


async def test_a_day_not_yet_measured_is_added_when_it_arrives(client, session, garden, hive, blooming):
    await started(session, garden, 3)
    await weather(session, garden, {3: (70, 0)})
    await client.get("/api/farm/hive")
    await weather(session, garden, {2: (70, 0), 1: (70, 0)})

    assert (await client.get("/api/farm/hive")).json()["honey"] == pytest.approx(0.3)


async def test_a_day_stored_after_a_later_one_was_read_still_counts_once(client, session, garden, hive, blooming):
    await started(session, garden, 3)
    await weather(session, garden, {3: (70, 0), 1: (70, 0)})
    assert (await client.get("/api/farm/hive")).json()["honey"] == pytest.approx(0.1)
    await weather(session, garden, {2: (70, 0)})

    assert (await client.get("/api/farm/hive")).json()["honey"] == pytest.approx(0.3)
    assert (await client.get("/api/farm/hive")).json()["honey"] == pytest.approx(0.3)


async def test_a_gap_no_forecast_can_fill_any_more_is_passed_over(client, session, garden, hive, blooming):
    await started(session, garden, 40)
    await weather(session, garden, {40: (70, 0), 2: (70, 0), 1: (70, 0)})

    assert (await client.get("/api/farm/hive")).json()["honey"] == pytest.approx(0.1)
    assert await session.scalar(select(Hive.since)) == TODAY - timedelta(days=30)


async def test_blooms_indoors_are_out_of_the_bees_reach(client, session, garden, hive, area, blooming):
    area.kind = AreaKind.indoor
    await session.commit()

    assert (await client.get("/api/farm/hive")).json()["blooms"] == 0


async def test_the_hive_fills_to_its_cap_and_never_loses_honey(client, session, garden, hive, pot, plant):
    for _ in range(12):
        session.add(Plant(pot_id=pot.id, care_profile_id=plant.care_profile_id, name="basil", stage=Stage.blooming))
    await started(session, garden, 30)
    await weather(session, garden, {back: (75, 0) for back in range(1, 31)})

    assert (await client.get("/api/farm/hive")).json()["honey"] == HOLDS


async def test_collecting_takes_whole_jars_and_pays_nothing(client, session, garden, hive, blooming):
    await started(session, garden, 25)
    await weather(session, garden, {back: (75, 0) for back in range(1, 26)})

    collected = (await client.post("/api/farm/hive/collect")).json()
    again = (await client.post("/api/farm/hive/collect")).json()

    assert (collected["taken"], collected["jars"]) == (2, 2)
    assert collected["honey"] == pytest.approx(0.5)
    assert (again["taken"], again["jars"]) == (0, 2)
    assert await session.scalar(select(Garden.coins)) == 0


def profile(key: str | None, species: str = "unlisted") -> CareProfile:
    return CareProfile(catalogue_key=key, species_key=species, display_name=species, category=Category.flowering,
                       water_interval_days=3, min_temp_f=40, max_temp_f=95, max_wind_mph=30, details={},
                       needs_review=False)


@pytest.mark.parametrize(
    ("key", "species", "variety"),
    [
        ("orange", "orange", Variety.citrus_blossom),
        ("kumquat", "kumquat", Variety.citrus_blossom),
        ("lavender", "lavender", Variety.herb),
        ("rosemary", "rosemary", Variety.herb),
        ("basil", "basil", Variety.herb),
        ("mint", "mint", Variety.herb),
        ("tomato", "tomato", Variety.wildflower),
        ("curry-leaf", "curry leaf", Variety.wildflower),
        (None, "thymus vulgaris", Variety.herb),
        (None, "citrus × latifolia", Variety.citrus_blossom),
        (None, "basil", Variety.wildflower),
    ],
)
def test_bloom_families_map_to_honey_varieties(key, species, variety):
    assert bloom_variety(profile(key, species)) is variety


def test_a_honey_takes_a_variety_name_only_when_most_of_it_came_from_there():
    assert variety_of({"citrus_blossom": 0.6, "herb": 0.4}, 1) is Variety.citrus_blossom
    assert variety_of({"citrus_blossom": 0.5, "herb": 0.5}, 1) is Variety.wildflower
    assert variety_of({"herb": 0.4, "citrus_blossom": 0.1}, 1) is Variety.wildflower
    assert variety_of({"herb": 2.2}, 4) is Variety.herb
    assert variety_of({}, 0) is Variety.wildflower


def test_every_variety_note_cites_a_source():
    assert set(NOTES) == set(Variety)
    assert all(note.name and note.note and note.source.startswith("https://") for note in NOTES.values())


async def blooms(session, pot, keys: list[str]) -> None:
    for key in keys:
        existing = await session.scalar(select(CareProfile).where(CareProfile.species_key == key))
        if existing is None:
            existing = profile(key, key)
            session.add(existing)
            await session.flush()
        session.add(Plant(pot_id=pot.id, care_profile_id=existing.id, name=key, stage=Stage.blooming))
    await session.commit()


async def test_honey_is_blended_by_the_families_in_bloom(client, session, garden, hive, pot):
    await blooms(session, pot, ["orange", "orange", "orange", "lavender"])
    await started(session, garden, 5)
    await weather(session, garden, {back: (75, 0) for back in range(1, 6)})

    read = (await client.get("/api/farm/hive")).json()

    assert read["honey"] == pytest.approx(2)
    assert read["blend"] == {"citrus_blossom": pytest.approx(1.5), "herb": pytest.approx(0.5)}
    assert read["variety"]["key"] == "citrus_blossom"
    assert read["variety"]["source"] == NOTES[Variety.citrus_blossom].source


async def test_collected_jars_are_named_for_their_blend_and_shelved_in_the_larder(client, session, garden, hive, pot):
    await blooms(session, pot, ["lavender", "lavender", "tomato"])
    await started(session, garden, 10)
    await weather(session, garden, {back: (75, 0) for back in range(1, 11)})

    collected = (await client.post("/api/farm/hive/collect")).json()

    assert (collected["taken"], collected["taken_variety"]["name"]) == (3, "Herb honey")
    assert collected["blend"] == {"herb": pytest.approx(0), "wildflower": pytest.approx(0)}
    assert (await session.scalar(select(HoneyJar))).jars == 3
    larder = (await client.get("/api/kitchen/larder")).json()
    assert [(line["variety"]["key"], line["count"], line["first_collected"]) for line in larder["honey"]] == [
        ("herb", 3, TODAY.isoformat())
    ]
    assert await session.scalar(select(Garden.coins)) == 0


async def test_the_honey_left_in_the_hive_keeps_its_blend(client, session, garden, hive, pot):
    await blooms(session, pot, ["orange", "lavender"])
    await started(session, garden, 12)
    await weather(session, garden, {back: (75, 0) for back in range(1, 13)})

    collected = (await client.post("/api/farm/hive/collect")).json()

    assert collected["taken_variety"]["key"] == "wildflower"
    assert collected["blend"] == {"citrus_blossom": pytest.approx(0.2), "herb": pytest.approx(0.2)}


async def test_honey_made_before_the_hive_kept_a_blend_is_wildflower(client, session, garden, hive):
    session.add(Hive(garden_id=garden.id, since=TODAY, honey=3))
    await session.commit()

    collected = (await client.post("/api/farm/hive/collect")).json()

    assert (collected["taken"], collected["taken_variety"]["key"]) == (3, "wildflower")
