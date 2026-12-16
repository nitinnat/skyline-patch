import asyncio
import os
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path

import pytest
from sqlalchemy import make_url, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import create_async_engine

from app.config import settings
from app.schema import SCRIPTS

BACKEND = Path(__file__).resolve().parents[1]
URL = make_url(settings.test_database_url)
SCRATCH = URL.set(database=f"{URL.database}_migration")
VERSION = "SELECT version_num FROM alembic_version"


async def run(url, *statements: str) -> list:
    engine = create_async_engine(url, isolation_level="AUTOCOMMIT")
    async with engine.connect() as conn:
        results = [(await conn.execute(text(statement))) for statement in statements]
        rows = results[-1].all() if results[-1].returns_rows else []
    await engine.dispose()
    return rows


def sql(*statements: str) -> list:
    return asyncio.run(run(SCRATCH, *statements))


def alembic(*args: str) -> subprocess.CompletedProcess:
    env = {**os.environ, "DATABASE_URL": SCRATCH.render_as_string(hide_password=False)}
    return subprocess.run([sys.executable, "-m", "alembic", *args], cwd=BACKEND, env=env, capture_output=True, text=True)  # noqa: S603  # this interpreter with fixed arguments


@pytest.fixture
def scratch_database():
    """A database of its own on the test server, so the real migrations run on something other than `garden`."""
    drop = f'DROP DATABASE IF EXISTS "{SCRATCH.database}" WITH (FORCE)'
    asyncio.run(run(settings.test_database_url, drop, f'CREATE DATABASE "{SCRATCH.database}"'))
    yield
    asyncio.run(run(settings.test_database_url, drop))


def stage_one_garden() -> None:
    assert alembic("upgrade", "0001").returncode == 0
    sql(
        "INSERT INTO gardens (name, latitude, longitude, timezone, coins) VALUES ('Home', 40.0, -100.0, 'America/Chicago', 0)",
        "INSERT INTO areas (garden_id, name, width_ft, depth_ft, sun, rain_reaches, sort_order) VALUES (1, 'Balcony', 4, 2, 'S', true, 0)",
        "INSERT INTO pots (area_id, x, y, size, sheltered, interval_factor, created_at) VALUES (1, 0, 0, 'M', false, 1.0, now())",
        "INSERT INTO care_profiles (species_key, display_name, category, water_interval_days, min_temp_f, max_temp_f, "
        "max_wind_mph, details, needs_review) VALUES "
        "('pudina', 'Pudina', 'leafy_herb', 4, 33, 91, 22, '{}', false), "
        "('mystery cutting', 'Mystery cutting', 'generic', 3, 40, 95, 30, '{}', true)",
    )


def test_upgrade_links_stage_one_profiles_and_keeps_their_numbers(scratch_database):
    stage_one_garden()

    upgraded = alembic("upgrade", "head")

    assert upgraded.returncode == 0, upgraded.stderr
    assert sql(
        "SELECT species_key, catalogue_key, water_interval_days, min_temp_f, max_temp_f, max_wind_mph, look, form "
        "FROM care_profiles ORDER BY id"
    ) == [("pudina", "mint", 4.0, 33, 91, 22, None, None), ("mystery cutting", None, 3.0, 40, 95, 30, None, None)]
    assert sql("SELECT outfit, beard FROM gardens") == [("everyday", True)]
    assert sql("SELECT kind, removed_at FROM areas") == [("balcony", None)]


def test_a_removed_pot_frees_its_cell_after_the_upgrade(scratch_database):
    stage_one_garden()
    alembic("upgrade", "head")

    sql(
        "UPDATE pots SET removed_at = now()",
        "INSERT INTO pots (area_id, x, y, size, sheltered, interval_factor, created_at) VALUES (1, 0, 0, 'S', false, 1.0, now())",
    )

    assert sql("SELECT count(*) FROM pots") == [(2,)]


def test_downgrade_refuses_while_removed_things_exist(scratch_database):
    stage_one_garden()
    alembic("upgrade", "head")
    sql("UPDATE pots SET removed_at = now()")
    head = sql(VERSION)

    refused = alembic("downgrade", "0001")

    assert refused.returncode != 0 and "1 removed pots and 0 removed areas" in refused.stderr
    assert sql(VERSION) == head
    assert sql("SELECT count(*) FROM pots WHERE removed_at IS NOT NULL") == [(1,)]

    sql("UPDATE pots SET removed_at = NULL")
    downgraded = alembic("downgrade", "0001")
    assert downgraded.returncode == 0, downgraded.stderr
    assert sql(VERSION) == [("0001",)]


def test_0003_gives_every_existing_pot_a_one_cell_footprint(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", "0002").returncode == 0

    upgraded = alembic("upgrade", "0003")

    assert upgraded.returncode == 0, upgraded.stderr
    assert sql("SELECT x, y, w, h, size FROM pots") == [(0, 0, 1, 1, "M")]


def test_0003_downgrade_refuses_while_a_pot_covers_more_than_one_cell(scratch_database):
    stage_one_garden()
    alembic("upgrade", "head")
    sql("UPDATE pots SET w = 2")
    head = sql(VERSION)

    refused = alembic("downgrade", "0002")

    assert refused.returncode != 0 and "1 pots cover more than one cell" in refused.stderr
    assert sql(VERSION) == head

    sql("UPDATE pots SET w = 1")
    assert alembic("downgrade", "0002").returncode == 0
    assert sql(VERSION) == [("0002",)]


def test_a_photo_entry_fits_the_care_log_after_the_upgrade(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", "head").returncode == 0

    sql("INSERT INTO care_logs (garden_id, pot_id, action, photo_path, created_at) VALUES (1, 1, 'photo', 'a.png', now())")

    assert sql("SELECT action, photo_path FROM care_logs") == [("photo", "a.png")]


def test_0007_adds_an_empty_wrap_up_day_and_a_grew_entry_fits_the_care_log(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", "head").returncode == 0

    sql("INSERT INTO care_logs (garden_id, pot_id, action, note, created_at) VALUES (1, 1, 'grew', 'blooming', now())")

    assert sql("SELECT name, wrap_up_on FROM gardens") == [("Home", None)]
    assert sql("SELECT action, note FROM care_logs") == [("grew", "blooming")]
    assert alembic("downgrade", "0006").returncode == 0
    assert sql("SELECT name, coins FROM gardens") == [("Home", 0)]


def test_0008_dates_each_plant_from_its_pot_or_the_plant_removed_before_it(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", "0007").returncode == 0
    sql(
        "UPDATE pots SET created_at = '2026-01-01T00:00:00Z'",
        "INSERT INTO plants (pot_id, care_profile_id, name, stage, removed_at, removed_reason) VALUES "
        "(1, 1, 'Pudina', 'growing', '2026-03-01T00:00:00Z', 'died'), (1, 1, 'Basil', 'seedling', NULL, NULL)",
    )

    assert alembic("upgrade", "head").returncode == 0

    assert sql("SELECT name, created_at, journal_seen_on FROM plants ORDER BY id") == [
        ("Pudina", datetime(2026, 1, 1, tzinfo=UTC), None),
        ("Basil", datetime(2026, 3, 1, tzinfo=UTC), None),
    ]
    assert alembic("downgrade", "0007").returncode == 0
    assert sql("SELECT name FROM plants ORDER BY id") == [("Pudina",), ("Basil",)]


def test_0011_adds_an_unseen_season_and_a_postcard_wall_that_downgrade_keeps(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", "head").returncode == 0

    assert sql("SELECT name, season_seen FROM gardens") == [("Home", None)]
    sql("INSERT INTO postcards (garden_id, season, year, kind, photo_path, created_at) "
        "VALUES (1, 'autumn', 2026, 'season', 'a.webp', now())")
    refused = alembic("downgrade", "0010")
    assert refused.returncode != 0 and "1 postcards would be lost" in refused.stderr
    assert sql("SELECT photo_path FROM postcards") == [("a.webp",)]
    sql("DELETE FROM postcards")
    assert alembic("downgrade", "0010").returncode == 0
    assert sql("SELECT name, coins FROM gardens") == [("Home", 0)]


def test_0004_adds_an_empty_place_name(scratch_database):
    stage_one_garden()

    assert alembic("upgrade", "head").returncode == 0
    assert sql("SELECT name, place_name FROM gardens") == [("Home", None)]


def test_0004_downgrade_refuses_while_a_garden_has_a_place_name(scratch_database):
    stage_one_garden()
    alembic("upgrade", "head")
    sql("UPDATE gardens SET place_name = 'Plainview, Nebraska'")

    refused = alembic("downgrade", "0003")

    assert refused.returncode != 0 and "1 gardens have a place name" in refused.stderr
    assert sql("SELECT place_name FROM gardens") == [("Plainview, Nebraska",)]

    sql("UPDATE gardens SET place_name = NULL")
    assert alembic("downgrade", "0003").returncode == 0
    assert sql(VERSION) == [("0003",)]


@pytest.mark.parametrize(
    ("change", "undo"),
    [
        ("UPDATE areas SET kind = 'bed'", "UPDATE areas SET kind = 'balcony'"),
        ("UPDATE gardens SET outfit = 'gardening'", "UPDATE gardens SET outfit = 'everyday'"),
        ("UPDATE gardens SET beard = false", "UPDATE gardens SET beard = true"),
        ("UPDATE care_profiles SET form = 'fern', light = 'shade' WHERE id = 2",
         "UPDATE care_profiles SET form = NULL, light = NULL"),
        ("UPDATE care_profiles SET look = '{}' WHERE id = 2", "UPDATE care_profiles SET look = NULL"),
    ],
)
def test_0002_downgrade_refuses_while_stage_two_settings_would_be_lost(scratch_database, change, undo):
    stage_one_garden()
    alembic("upgrade", "0002")
    sql(change)

    refused = alembic("downgrade", "0001")

    assert refused.returncode != 0 and "Refusing to downgrade" in refused.stderr
    assert sql(VERSION) == [("0002",)]

    sql(undo)
    assert alembic("downgrade", "0001").returncode == 0


def test_0005_allows_one_garden_and_adds_paired_devices(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", "head").returncode == 0

    with pytest.raises(Exception, match="uq_gardens_one"):
        sql("INSERT INTO gardens (name, latitude, longitude, timezone, coins) VALUES ('Two', 40.0, -100.0, 'America/Chicago', 0)")
    sql("INSERT INTO paired_devices (token_hash, name, created_at, last_seen) VALUES ('h', 'Safari on iPhone', now(), now())")
    assert sql("SELECT name FROM paired_devices") == [("Safari on iPhone",)]


def test_0005_downgrade_refuses_while_devices_are_paired(scratch_database):
    stage_one_garden()
    alembic("upgrade", "head")
    sql("INSERT INTO paired_devices (token_hash, name, created_at, last_seen) VALUES ('h', 'Phone', now(), now())")

    refused = alembic("downgrade", "0004")

    assert refused.returncode != 0 and "1 paired devices" in refused.stderr
    sql("DELETE FROM paired_devices")
    assert alembic("downgrade", "0004").returncode == 0


def test_0009_adds_an_empty_field_guide_and_its_downgrade_refuses_while_it_holds_sightings(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", "head").returncode == 0
    assert sql("SELECT count(*) FROM sightings") == [(0,)]
    sql("INSERT INTO sightings (garden_id, kind, first_seen_at) VALUES (1, 'american_robin', now())")

    refused = alembic("downgrade", "0008")

    assert refused.returncode != 0 and "1 sightings" in refused.stderr
    sql("DELETE FROM sightings")
    assert alembic("downgrade", "0008").returncode == 0
    assert sql("SELECT name FROM gardens") == [("Home",)]


QUESTS = [("done", 10), ("done", 5), ("done", 15), ("open", 10), ("expired", 10)]


def test_0006_backfills_experience_from_done_quests_and_can_run_again(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", "0005").returncode == 0
    sql(
        "UPDATE gardens SET coins = 7",
        "INSERT INTO plants (pot_id, care_profile_id, name, stage) VALUES (1, 1, 'Mint', 'growing')",
        "INSERT INTO quests (garden_id, day, kind, pot_id, plant_id, reason, reward_coins, status) VALUES "
        "(1, '2026-01-14', 'water', 1, 1, 'Dry.', 10, 'done'), (1, '2026-01-14', 'look_in', 1, 1, 'Look.', 5, 'done'), "
        "(1, '2026-01-15', 'protect', 1, 1, 'Frost.', 15, 'done'), (1, '2026-01-15', 'water', 1, 1, 'Dry.', 10, 'open'), "
        "(1, '2026-01-13', 'water', 1, 1, 'Dry.', 10, 'expired')",
    )

    upgraded = alembic("upgrade", "head")

    assert upgraded.returncode == 0, upgraded.stderr
    assert sql("SELECT coins, xp FROM gardens") == [(7, 30)]
    assert sql("SELECT status, reward_coins FROM quests ORDER BY id") == QUESTS

    assert alembic("downgrade", "0005").returncode == 0
    assert sql("SELECT count(*) FROM information_schema.columns WHERE table_name = 'gardens' AND column_name = 'xp'") == [(0,)]
    assert alembic("upgrade", "head").returncode == 0
    assert sql("SELECT coins, xp FROM gardens") == [(7, 30)]
    assert sql("SELECT status, reward_coins FROM quests ORDER BY id") == QUESTS


def test_0006_starts_a_garden_without_done_quests_at_zero(scratch_database):
    stage_one_garden()

    assert alembic("upgrade", "head").returncode == 0
    assert sql("SELECT xp FROM gardens") == [(0,)]


def test_the_migrations_build_exactly_the_models(scratch_database):
    assert alembic("upgrade", "head").returncode == 0

    checked = alembic("check")

    assert checked.returncode == 0, checked.stdout + checked.stderr


APP_START = """
import asyncio
from app.db import SessionLocal
from app.deps import current_garden
from app.main import app, lifespan

async def main():
    async with lifespan(app):
        async with SessionLocal() as session:
            print("uses", (await current_garden(session)).name)

asyncio.run(main())
"""


def start_app(tmp_path) -> subprocess.CompletedProcess:
    env = {**os.environ, "DATABASE_URL": SCRATCH.render_as_string(hide_password=False),
           "CA_DIR": str(tmp_path / "ca"), "TLS_DIR": str(tmp_path / "tls")}
    return subprocess.run([sys.executable, "-c", APP_START], cwd=BACKEND, env=env, capture_output=True, text=True)  # noqa: S603  # this interpreter with fixed arguments


def test_0005_keeps_two_gardens_from_an_old_save_and_the_app_still_starts(scratch_database, tmp_path):
    stage_one_garden()
    assert alembic("upgrade", "0004").returncode == 0
    sql(
        "INSERT INTO gardens (name, latitude, longitude, timezone, coins) VALUES ('Twice', 40.0, -100.0, 'America/Chicago', 0)",
        "INSERT INTO care_logs (garden_id, pot_id, action, created_at) VALUES (1, 1, 'watered', now()), (2, NULL, 'watered', now())",
    )

    upgraded = alembic("upgrade", "head")

    assert upgraded.returncode == 0, upgraded.stderr
    assert "2 gardens exist (ids [1, 2]); the game uses garden 1" in upgraded.stderr
    assert sql("SELECT id, name FROM gardens ORDER BY id") == [(1, "Home"), (2, "Twice")]
    assert sql("SELECT count(*) FROM care_logs") == [(2,)]
    assert sql("SELECT count(*) FROM pg_indexes WHERE indexname = 'uq_gardens_one'") == [(0,)]
    started = start_app(tmp_path)
    assert started.returncode == 0, started.stderr
    assert "uses Home" in started.stdout and "[gardens] 2 gardens exist (ids [1, 2]); the game uses garden 1" in started.stderr

    assert alembic("downgrade", "0004").returncode == 0
    assert sql("SELECT count(*) FROM gardens") == [(2,)]


def test_after_the_owner_keeps_one_garden_the_schema_matches_the_models(scratch_database):
    stage_one_garden()
    alembic("upgrade", "0004")
    sql("INSERT INTO gardens (name, latitude, longitude, timezone, coins) VALUES ('Twice', 40.0, -100.0, 'America/Chicago', 0)")
    alembic("upgrade", "head")
    assert alembic("check").returncode != 0

    sql("DELETE FROM gardens WHERE id = 2", "CREATE UNIQUE INDEX uq_gardens_one ON gardens ((true))")

    checked = alembic("check")
    assert checked.returncode == 0, checked.stdout + checked.stderr


def test_0010_adds_land_and_its_downgrade_refuses_while_any_is_owned(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", "head").returncode == 0
    sql("INSERT INTO land_plots (garden_id, plot_key, bought_at) VALUES (1, 'east_meadow', now())")

    refused = alembic("downgrade", "0009")

    assert refused.returncode != 0 and "1 plots of land were bought" in refused.stderr
    assert sql("SELECT plot_key FROM land_plots") == [("east_meadow",)]

    sql("DELETE FROM land_plots")
    assert alembic("downgrade", "0009").returncode == 0
    assert sql(VERSION) == [("0009",)]


def test_0012_starts_every_cottage_plain_and_refuses_to_downgrade_once_one_is_built(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", "0012").returncode == 0
    assert sql("SELECT name, home_level FROM gardens") == [("Home", 0)]
    sql("UPDATE gardens SET home_level = 2")
    head = sql(VERSION)

    refused = alembic("downgrade", "0011")

    assert refused.returncode != 0 and "the cottage has upgrades" in refused.stderr
    assert sql(VERSION) == head
    sql("UPDATE gardens SET home_level = 0")
    assert alembic("downgrade", "0011").returncode == 0
    assert sql(VERSION) == [("0011",)]


def test_0013_starts_every_decoration_unturned_and_refuses_to_downgrade_once_one_is_turned(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", "0013").returncode == 0
    sql("INSERT INTO owned_decorations (garden_id, item_key, x, y) VALUES (1, 'hammock', 10, 20)")
    assert sql("SELECT item_key, turns FROM owned_decorations") == [("hammock", 0)]
    sql("UPDATE owned_decorations SET turns = 1")

    refused = alembic("downgrade", "0012")

    assert refused.returncode != 0 and "1 decorations are turned" in refused.stderr
    assert sql(VERSION) == [("0013",)]
    sql("UPDATE owned_decorations SET turns = 0")
    assert alembic("downgrade", "0012").returncode == 0
    assert sql(VERSION) == [("0012",)]


def test_0014_adds_landscaping_and_its_downgrade_refuses_while_any_is_laid(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", "head").returncode == 0
    sql("INSERT INTO landscape_tiles (garden_id, x, y, layer, kind) VALUES (1, 10, 20, 'ground', 'gravel')")

    refused = alembic("downgrade", "0013")

    assert refused.returncode != 0 and "1 landscaped tiles were bought" in refused.stderr
    assert sql("SELECT kind FROM landscape_tiles") == [("gravel",)]

    sql("DELETE FROM landscape_tiles")
    assert alembic("downgrade", "0013").returncode == 0
    assert sql(VERSION) == [("0013",)]


def test_0015_leaves_every_area_outdoors_and_refuses_to_downgrade_while_a_room_exists(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", "head").returncode == 0
    assert sql("SELECT kind, room FROM areas") == [("balcony", None)]
    sql(
        "INSERT INTO areas (garden_id, name, width_ft, depth_ft, sun, rain_reaches, sort_order, kind, room) "
        "VALUES (1, 'Living room', 8, 6, 'W', false, 1, 'indoor', 'living')"
    )

    head = sql(VERSION)

    refused = alembic("downgrade", "0014")

    assert refused.returncode != 0 and "1 indoor areas would lose their room" in refused.stderr
    assert sql(VERSION) == head
    sql("DELETE FROM areas WHERE kind = 'indoor'")
    assert alembic("downgrade", "0014").returncode == 0
    assert sql(VERSION) == [("0014",)]


def test_0016_adds_furniture_and_its_downgrade_refuses_while_any_is_owned(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", "head").returncode == 0
    sql("INSERT INTO owned_furniture (garden_id, item_key, interior, x, y) VALUES (1, 'sofa', 'cottage', 4, 2)")
    assert sql("SELECT item_key, turns FROM owned_furniture") == [("sofa", 0)]
    head = sql(VERSION)

    refused = alembic("downgrade", "0015")

    assert refused.returncode != 0 and "1 pieces of furniture were bought" in refused.stderr
    assert sql(VERSION) == head
    sql("DELETE FROM owned_furniture")
    assert alembic("downgrade", "0015").returncode == 0
    assert sql(VERSION) == [("0015",)]


def test_0028_adds_an_empty_amount_to_every_harvest_and_its_downgrade_refuses_while_one_is_counted(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", "0028").returncode == 0
    sql(
        "INSERT INTO care_logs (garden_id, pot_id, action, created_at) VALUES (1, 1, 'picked', now())",
        "INSERT INTO care_logs (garden_id, pot_id, action, amount, created_at) VALUES (1, 1, 'picked', 6, now())",
    )
    assert sql("SELECT amount FROM care_logs ORDER BY id") == [(None,), (6,)]

    refused = alembic("downgrade", "0027")

    assert refused.returncode != 0 and "1 harvests say how many were picked" in refused.stderr
    assert sql(VERSION) == [("0028",)]
    sql("UPDATE care_logs SET amount = NULL")
    assert alembic("downgrade", "0027").returncode == 0
    assert sql(VERSION) == [("0027",)]


# Found by its file, so the test holds when the migration is renumbered at merge.
BEFORE_UNDO = next(
    script.down_revision for script in SCRIPTS.walk_revisions() if script.path.endswith("_answer_undos.py")
)


def test_the_undo_migration_marks_done_quests_paid_and_refuses_to_downgrade_while_a_paid_quest_is_not_done(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", BEFORE_UNDO).returncode == 0
    sql(
        "INSERT INTO plants (pot_id, care_profile_id, name, stage) VALUES (1, 1, 'Mint', 'growing')",
        "INSERT INTO quests (garden_id, day, kind, pot_id, plant_id, reason, reward_coins, status) VALUES "
        "(1, '2026-01-14', 'water', 1, 1, 'Dry.', 10, 'done'), (1, '2026-01-15', 'water', 1, 1, 'Dry.', 10, 'open'), "
        "(1, '2026-01-13', 'water', 1, 1, 'Dry.', 10, 'expired')",
    )

    assert alembic("upgrade", "head").returncode == 0

    assert sql("SELECT status, paid FROM quests ORDER BY id") == [("done", True), ("open", False), ("expired", False)]
    assert sql("SELECT count(*) FROM answer_undos") == [(0,)]
    sql("UPDATE quests SET paid = true WHERE status <> 'done'")
    head = sql(VERSION)

    refused = alembic("downgrade", BEFORE_UNDO)

    assert refused.returncode != 0 and "2 quests were reopened by an undo" in refused.stderr
    assert sql(VERSION) == head
    sql("UPDATE quests SET status = 'done' WHERE status = 'open'")
    assert "1 quests were reopened by an undo" in alembic("downgrade", BEFORE_UNDO).stderr
    sql("UPDATE quests SET paid = false WHERE status = 'expired'")
    assert alembic("downgrade", BEFORE_UNDO).returncode == 0
    assert sql(VERSION) == [(BEFORE_UNDO,)]


def test_0032_lets_a_project_quest_have_no_pot_claims_each_project_once_and_downgrade_refuses_while_one_exists(
    scratch_database,
):
    stage_one_garden()
    assert alembic("upgrade", "head").returncode == 0
    sql(
        "INSERT INTO quests (garden_id, day, kind, reason, reward_coins, status) VALUES "
        "(1, '2026-01-15', 'project', 'Herb Shelf', 200, 'done')",
        "INSERT INTO project_claims (garden_id, key, year, claimed_on) VALUES (1, 'herb_shelf', NULL, '2026-01-15')",
    )
    head = sql(VERSION)

    with pytest.raises(IntegrityError):
        sql("INSERT INTO project_claims (garden_id, key, year, claimed_on) VALUES (1, 'herb_shelf', NULL, '2026-01-16')")
    refused = alembic("downgrade", "0031")

    assert refused.returncode != 0 and "1 project quests have no pot" in refused.stderr
    assert sql(VERSION) == head
    sql("DELETE FROM quests")
    assert alembic("downgrade", "0031").returncode == 0
    assert sql(VERSION) == [("0031",)]


BEFORE_PARENTS = next(
    script.down_revision for script in SCRIPTS.walk_revisions() if script.path.endswith("_plant_parents.py")
)


def test_the_parent_migration_starts_every_plant_unlinked_and_refuses_to_downgrade_while_one_is_linked(
    scratch_database,
):
    stage_one_garden()
    assert alembic("upgrade", "head").returncode == 0
    sql(
        "INSERT INTO plants (pot_id, care_profile_id, name, stage) VALUES (1, 1, 'Mint', 'growing')",
        "INSERT INTO care_logs (garden_id, pot_id, plant_id, action, created_at) VALUES (1, 1, 1, 'cutting', now())",
        "INSERT INTO plants (pot_id, care_profile_id, name, stage, parent_log_id) VALUES (1, 1, 'Mint', 'growing', 1)",
    )
    head = sql(VERSION)

    refused = alembic("downgrade", BEFORE_PARENTS)

    assert refused.returncode != 0 and "1 plants name the plant they grew from" in refused.stderr
    assert sql(VERSION) == head
    sql("DELETE FROM care_logs")
    assert sql("SELECT parent_log_id FROM plants ORDER BY id") == [(None,), (None,)]
    assert alembic("downgrade", BEFORE_PARENTS).returncode == 0
    assert sql(VERSION) == [(BEFORE_PARENTS,)]


BEFORE_REAL_SIGHTINGS = next(
    script.down_revision for script in SCRIPTS.walk_revisions() if script.path.endswith("_real_sightings.py")
)


def test_real_sightings_start_uncounted_and_the_downgrade_refuses_while_one_is_seen_for_real(scratch_database):
    stage_one_garden()
    assert alembic("upgrade", "head").returncode == 0
    sql("INSERT INTO sightings (garden_id, kind, first_seen_at) VALUES (1, 'american_robin', now())")
    assert sql("SELECT real_count, real_last_seen_on FROM sightings") == [(0, None)]
    sql("INSERT INTO sightings (garden_id, kind, real_count, real_last_seen_on) VALUES (1, 'monarch', 1, '2026-07-04')")

    refused = alembic("downgrade", BEFORE_REAL_SIGHTINGS)

    assert refused.returncode != 0 and "1 kinds seen for real" in refused.stderr
    sql("DELETE FROM sightings WHERE kind = 'monarch'")
    assert alembic("downgrade", BEFORE_REAL_SIGHTINGS).returncode == 0
    assert sql("SELECT kind FROM sightings") == [("american_robin",)]
