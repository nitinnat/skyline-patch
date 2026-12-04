from datetime import UTC, date, datetime

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.models import (
    AreaKind,
    CareLog,
    CareProfile,
    Category,
    LogAction,
    Outfit,
    Plant,
    Pot,
    PotSize,
    Quest,
    QuestKind,
    QuestStatus,
)

NOW = datetime(2026, 1, 15, 18, 0, tzinfo=UTC)
DAY = date(2026, 1, 15)


def profile(species_key: str) -> CareProfile:
    return CareProfile(
        species_key=species_key,
        display_name="Basil",
        category=Category.leafy_herb,
        water_interval_days=3,
        min_temp_f=40,
        max_temp_f=95,
        max_wind_mph=30,
        details={},
        needs_review=False,
    )


def quest(kind: QuestKind, pot: Pot, plant: Plant) -> Quest:
    return Quest(garden_id=1, day=DAY, kind=kind, pot_id=pot.id, plant_id=plant.id, reason="Because.", reward_coins=10)


async def plant_in(session, pot: Pot, plant: Plant) -> Plant:
    other = Plant(pot_id=pot.id, care_profile_id=plant.care_profile_id, name="mint", stage=plant.stage)
    session.add(other)
    await session.flush()
    return other


async def test_pot_cell_unique_per_area(session, area):
    session.add_all(
        [
            Pot(area_id=area.id, x=1, y=1, size=PotSize.M, created_at=NOW),
            Pot(area_id=area.id, x=1, y=1, size=PotSize.S, created_at=NOW),
        ]
    )
    with pytest.raises(IntegrityError, match="uq_pots_area_cell"):
        await session.flush()


async def test_a_removed_pot_frees_its_cell(session, area):
    session.add_all(
        [
            Pot(area_id=area.id, x=1, y=1, size=PotSize.M, created_at=NOW, removed_at=NOW),
            Pot(area_id=area.id, x=1, y=1, size=PotSize.M, created_at=NOW, removed_at=NOW),
            Pot(area_id=area.id, x=1, y=1, size=PotSize.S, created_at=NOW),
        ]
    )
    await session.flush()

    assert await session.scalar(select(func.count()).select_from(Pot)) == 3


async def test_garden_and_area_defaults(session, garden, area):
    await session.refresh(garden)
    await session.refresh(area)
    assert (garden.outfit, garden.beard, area.kind, area.removed_at) == (Outfit.everyday, True, AreaKind.balcony, None)


async def test_profile_look_columns_start_empty(session):
    basil = profile("basil")
    session.add(basil)
    await session.flush()

    assert (basil.catalogue_key, basil.model, basil.form, basil.look, basil.light, basil.notes) == (None,) * 6


async def test_species_key_unique(session):
    session.add_all([profile("basil"), profile("basil")])
    with pytest.raises(IntegrityError, match="uq_care_profiles_species_key"):
        await session.flush()


async def test_one_quest_per_kind_and_pot_per_day(session, pot, plant):
    session.add_all([quest(QuestKind.water, pot, plant), quest(QuestKind.water, pot, plant)])
    with pytest.raises(IntegrityError, match="uq_quests_kind_pot_day"):
        await session.flush()


async def test_different_kinds_share_a_pot_and_day(session, pot, plant):
    session.add_all([quest(QuestKind.water, pot, plant), quest(QuestKind.protect, pot, plant), quest(QuestKind.look_in, pot, plant)])
    await session.flush()

    assert await session.scalar(select(func.count()).select_from(Quest)) == 3


async def test_one_look_in_per_day(session, pot, other_pot, plant):
    other_plant = await plant_in(session, other_pot, plant)
    session.add_all([quest(QuestKind.look_in, pot, plant), quest(QuestKind.look_in, other_pot, other_plant)])
    with pytest.raises(IntegrityError, match="uq_quests_look_in_day"):
        await session.flush()


async def test_defaults(session, pot, plant):
    q = quest(QuestKind.water, pot, plant)
    session.add(q)
    await session.flush()

    assert (pot.sheltered, pot.interval_factor, q.status) == (False, 1.0, QuestStatus.open)


async def test_deleting_pot_keeps_care_log(session, pot):
    log = CareLog(garden_id=1, pot_id=pot.id, action=LogAction.watered, created_at=NOW)
    session.add(log)
    await session.flush()
    await session.delete(pot)
    await session.flush()
    await session.refresh(log)
    assert log.pot_id is None


async def test_deleting_area_removes_pots_plants_and_quests(session, area, pot, plant):
    q = quest(QuestKind.water, pot, plant)
    session.add(q)
    await session.flush()
    log = CareLog(garden_id=1, pot_id=pot.id, plant_id=plant.id, quest_id=q.id, action=LogAction.watered, created_at=NOW)
    session.add(log)
    await session.flush()

    await session.delete(area)
    await session.flush()
    await session.refresh(log)

    for model in (Pot, Plant, Quest):
        assert await session.scalar(select(func.count()).select_from(model)) == 0
    assert (log.pot_id, log.plant_id, log.quest_id) == (None, None, None)
