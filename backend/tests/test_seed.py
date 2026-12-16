from datetime import timedelta

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.beds.models import BedPlanting
from app.catalogue import match_name
from app.config import settings
from app.dev import seed as seed_module
from app.dev.established import COINS, FURNITURE, LEVEL, WEEKS
from app.dev.seed import ALLOWED, DEV_MARK, DEV_SERVER, GardenExists, NotDevelopment, require_development, seed
from app.farm.catalogue import HOME
from app.greenhouse.models import Sowing
from app.interior.models import OwnedFurniture
from app.models import (
    Area,
    AreaKind,
    CareLog,
    CareProfile,
    Category,
    Garden,
    LandPlot,
    LandscapeTile,
    LogAction,
    OwnedDecoration,
    Plant,
    Pot,
    Quest,
    Stage,
    Sun,
)
from app.quests.economy import level_progress
from app.profiles.data import ProfileData, species_key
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


DEV_URL = "postgresql+asyncpg://garden:garden@postgres:5432/garden"


def network(**hosts: str):
    return lambda host: {hosts[host]} if host in hosts else set()


DEV_NETWORK = network(postgres="10.0.0.2", **{DEV_SERVER: "10.0.0.2"})


def test_reset_is_refused_without_the_development_flag():
    with pytest.raises(NotDevelopment, match=f"only where {ALLOWED}=1"):
        require_development(DEV_URL, False, DEV_NETWORK)


def test_reset_is_refused_on_any_other_database_name():
    with pytest.raises(NotDevelopment, match="not 'garden_year'. Nothing was changed."):
        require_development(DEV_URL.replace("/garden", "/garden_year"), True, DEV_NETWORK)


@pytest.mark.parametrize(
    "resolve",
    [network(postgres="10.0.0.2"), network(postgres="10.0.0.2", **{DEV_SERVER: "10.0.9.9"}), network()],
    ids=["not-on-the-dev-network", "another-server", "nothing-resolves"],
)
def test_reset_is_refused_unless_the_server_is_the_development_stacks(resolve):
    with pytest.raises(NotDevelopment, match=f"{DEV_SERVER}, and 'postgres' is not it. Nothing was changed."):
        require_development(DEV_URL, True, resolve)


def test_reset_is_allowed_on_the_development_database():
    require_development(DEV_URL, True, DEV_NETWORK)


async def the_mark(session) -> str | None:
    return await session.scalar(
        text("SELECT shobj_description(oid, 'pg_database') FROM pg_database WHERE datname = current_database()")
    )


async def test_seeding_marks_the_database(session, seeded):
    assert await the_mark(session) == DEV_MARK


@pytest.fixture
async def unmarked(session):
    name = session.bind.dialect.identifier_preparer.quote(await session.scalar(text("SELECT current_database()")))
    await session.execute(text(f"COMMENT ON DATABASE {name} IS NULL"))
    await session.commit()


@pytest.fixture
def command(session, monkeypatch):
    """Runs the command against the test database. `stack(flag, names)` makes it look like the development stack's
    by its flag and by its names, each independently."""
    monkeypatch.setattr(seed_module, "SessionLocal", lambda: AsyncSession(session.bind, expire_on_commit=False))
    monkeypatch.setattr(seed_module, "engine", session.bind)

    def stack(flag: bool = True, names: bool = True) -> None:
        if flag:
            monkeypatch.setenv(ALLOWED, "1")
        else:
            monkeypatch.delenv(ALLOWED, raising=False)
        monkeypatch.setattr(settings, "database_url", DEV_URL if names else settings.test_database_url)
        monkeypatch.setattr(seed_module, "addresses", DEV_NETWORK)

    return stack


@pytest.fixture
async def real_garden(session, unmarked, media_dir):
    session.add(Garden(name="Back garden", latitude=40.0, longitude=-100.0, timezone="America/Chicago", coins=7))
    await session.flush()
    session.add(CareLog(garden_id=1, action=LogAction.photo, photo_path="kept.jpg", created_at=DEFAULT_NOW))
    await session.commit()
    (media_dir / "thumbs").mkdir()
    (media_dir / "thumbs" / "kept.jpg").write_bytes(b"x")
    (media_dir / "kept.jpg").write_bytes(b"x")


def files(media_dir) -> list[str]:
    return sorted(str(path.relative_to(media_dir)) for path in media_dir.rglob("*"))


@pytest.mark.parametrize("flag", [False, True], ids=["no-flag", "flag"])
@pytest.mark.parametrize("names", [False, True], ids=["other-names", "dev-names"])
async def test_reset_never_touches_a_garden_the_seed_did_not_make(session, real_garden, command, media_dir, flag, names):
    command(flag, names)

    with pytest.raises(SystemExit, match="Refused"):
        await seed_module.main(["--reset"])

    assert await counts(session) == [1, 0, 0, 0, 0, 0, 1]
    assert await session.scalar(select(Garden.name)) == "Back garden"
    assert files(media_dir) == ["kept.jpg", "thumbs", "thumbs/kept.jpg"]


@pytest.mark.parametrize(("flag", "names"), [(False, True), (True, False)], ids=["no-flag", "other-names"])
async def test_reset_of_a_marked_database_still_needs_the_flag_and_names(session, seeded, command, media_dir, flag, names):
    command(flag, names)

    with pytest.raises(SystemExit, match="Refused"):
        await seed_module.main(["--reset"])

    assert await counts(session) == [1, 2, 6, 7, 7, 0, 0]


async def test_without_reset_a_garden_still_refuses(session, seeded, command):
    command()

    with pytest.raises(SystemExit, match="A garden already exists. Nothing was seeded."):
        await seed_module.main([])


async def test_reset_empties_a_marked_garden_and_its_photos_then_seeds(session, seeded, command, media_dir):
    command()
    (media_dir / "thumbs").mkdir()
    (media_dir / "thumbs" / "old.jpg").write_bytes(b"x")
    (media_dir / "old.jpg").write_bytes(b"x")
    session.add(CareLog(garden_id=1, action=LogAction.noted, note="old", created_at=DEFAULT_NOW))
    await session.commit()

    await seed_module.main(["--reset"])

    assert await counts(session) == [1, 2, 6, 7, 7, 0, 0]
    assert await session.scalar(select(Garden.id)) == 1
    assert list(media_dir.iterdir()) == []


async def test_reset_seeds_an_empty_unmarked_database(session, unmarked, command, media_dir):
    command()

    await seed_module.main(["--reset"])

    assert await counts(session) == [1, 2, 6, 7, 7, 0, 0]
    assert await the_mark(session) == DEV_MARK


async def test_reset_keeps_the_new_established_photos(session, seeded, command, media_dir):
    command()
    (media_dir / "old.jpg").write_bytes(b"x")

    await seed_module.main(["--reset", "--profile", "established"])

    stored = set(await session.scalars(select(CareLog.photo_path).where(CareLog.action == LogAction.photo)))
    assert len(stored) == 3
    assert {path.name for path in media_dir.iterdir()} == stored


async def test_a_failed_reset_keeps_the_rows_and_their_photos(session, seeded, command, media_dir, monkeypatch):
    command()
    (media_dir / "old.jpg").write_bytes(b"x")

    async def broken(*args):
        raise RuntimeError("seed failed")

    monkeypatch.setattr(seed_module, "seed", broken)

    with pytest.raises(RuntimeError):
        await seed_module.main(["--reset"])

    assert await counts(session) == [1, 2, 6, 7, 7, 0, 0]
    assert files(media_dir) == ["old.jpg"]


@pytest.fixture
async def established(session):
    await seed(session, DEFAULT_NOW, "established")
    await session.commit()


async def rows(session, table, *where) -> list:
    return list(await session.scalars(select(table).where(*where)))


async def test_established_garden_is_a_kept_one(session, established):
    garden = (await session.scalars(select(Garden).execution_options(populate_existing=True))).one()

    assert (level_progress(garden.xp)[0], garden.coins, garden.home_level) == (LEVEL, COINS, len(HOME))
    assert set(await session.scalars(select(Pot.created_at).join(Area).where(Area.kind == AreaKind.balcony))) == {
        DEFAULT_NOW - timedelta(weeks=WEEKS)
    }
    assert [plot.plot_key for plot in await rows(session, LandPlot)] == ["east_meadow"]


async def test_established_garden_has_a_greenhouse_bed_landscaping_and_furniture(session, established):
    assert len(await rows(session, Area, Area.kind == AreaKind.nursery)) == 1
    assert len(await rows(session, Sowing, Sowing.sprouted_on.is_not(None))) == 1
    assert all(decoration.x is not None for decoration in await rows(session, OwnedDecoration))
    assert len(await rows(session, OwnedDecoration)) == 5
    assert len(await rows(session, BedPlanting)) == 3
    assert {tile.kind for tile in await rows(session, LandscapeTile)} == {
        "hedge", "edging", "gravel_path", "mulch", "box_shrub", "flowering_shrub"
    }
    furniture = await rows(session, OwnedFurniture)
    assert len(furniture) == len(FURNITURE)
    assert {piece.interior for piece in furniture} == {"cottage"}


async def test_established_garden_has_weeks_of_care_photos_and_sheltered_pots(session, established, media_dir):
    logs = await rows(session, CareLog)
    actions = {log.action for log in logs}
    photos = [log.photo_path for log in logs if log.action is LogAction.photo]

    assert {LogAction.watered, LogAction.looked_ok, LogAction.grew, LogAction.picked, LogAction.noted} <= actions
    assert min(log.created_at for log in logs if log.action is LogAction.watered) < DEFAULT_NOW - timedelta(weeks=5)
    assert sorted(log.amount for log in logs if log.action is LogAction.picked and log.amount) == [4, 6]
    assert len(photos) == 3
    assert all((media_dir / name).read_bytes().startswith(b"\xff\xd8\xff") for name in photos)
    assert len(await rows(session, Pot, Pot.sheltered)) == 2


async def test_established_garden_plays(client, established):
    assert (await client.get("/api/today")).status_code == 200
    assert (await client.get("/api/farm")).status_code == 200
