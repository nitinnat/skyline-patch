import logging
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.deps import current_garden, get_now, get_session
from app.catalogue.harvest import Harvest, ends_with_harvest, harvest_now, harvest_of
from app.catalogue.schemas import Key
from app.garden.deps import get_plant
from app.garden.service import catalogue_entry, lock_pot, remove_plant
from app.ids import RowId
from app.journal.almanac import AlmanacOut, read_almanac
from app.journal.firsts import FirstsOut, read_firsts
from app.journal.lessons import LessonsOut, read_lessons
from app.journal.on_this_day import OnThisDayOut, read_on_this_day
from app.journal.report_cards import PlantCardsOut, read_report_cards
from app.journal.propagation import family
from app.journal.record import HarvestsOut, PhotosOut, read_harvests, read_photos
from app.journal.schemas import AmountIn, FirstSeenIn, JournalOut, PickedOut, PickIn, SymptomIn, SymptomOut
from app.journal.service import celebrated_by, last_fed, noticed, stories
from app.journal.sowing_calendar import SowingCalendarOut, read_sowing_calendar
from app.journal.year_on_year import YearOnYearOut, read_year_on_year
from app.kitchen.larder import refuse_overdrawn
from app.models import Area, CareLog, CareProfile, Garden, LogAction, Plant, Pot, YearFirst
from app.quests.actions import add_answer, add_log, countable
from app.quests.sync import UNDER_GLASS

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/plants/{plant_id}/journal", response_model=JournalOut)
async def read_journal(
    plant: Plant = Depends(get_plant),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> JournalOut:
    yard = await session.scalar(select(Area.name).join(Pot).where(Pot.id == plant.pot_id))
    story = (await stories(session, garden, [plant], now))[plant.id]
    parent, children = await family(session, garden, plant)
    return JournalOut(
        plant={
            "id": plant.id,
            "pot_id": plant.pot_id,
            "name": plant.name,
            "variety": plant.variety,
            "species": plant.care_profile.display_name,
            "stage": plant.stage,
            "yard": yard,
            "since": story.since,
        },
        photos=story.photos,
        milestones=story.milestones,
        totals=story.totals,
        threads=story.threads,
        waterings=story.waterings,
        parent=parent,
        children=children,
    )


@router.get("/almanac", response_model=AlmanacOut)
async def almanac(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> AlmanacOut:
    return await read_almanac(session, garden, now)


@router.get("/firsts", response_model=FirstsOut)
async def firsts(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> FirstsOut:
    return await read_firsts(session, garden, now)


@router.post("/firsts/seen", status_code=204)
async def mark_first_seen(
    body: FirstSeenIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> None:
    due = (await read_firsts(session, garden, now)).due
    if not any((first.kind, first.year) == (body.kind, body.year) for first in due):
        raise HTTPException(409, "That first has not happened recently, or the farm has already marked it.")
    marked = await session.scalar(
        insert(YearFirst)
        .values(garden_id=garden.id, kind=body.kind, year=body.year, marked_at=now)
        .on_conflict_do_nothing()
        .returning(YearFirst.id)
    )
    if marked is None:
        raise HTTPException(409, "The farm has already marked that first.")
    await session.commit()
    logger.info("[first_seen] garden=%s kind=%s year=%s", garden.id, body.kind, body.year)


@router.get("/on-this-day", response_model=OnThisDayOut)
async def on_this_day(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> OnThisDayOut:
    return await read_on_this_day(session, garden, now)


@router.get("/year-on-year/{year}", response_model=YearOnYearOut)
async def year_on_year(
    year: Annotated[int, Path(ge=2000, le=2200)],
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> YearOnYearOut:
    return await read_year_on_year(session, garden, year, garden_today(garden.timezone, now))


@router.get("/almanac/plants", response_model=PlantCardsOut)
async def report_cards(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> PlantCardsOut:
    return await read_report_cards(session, garden, now)


@router.get("/almanac/lessons", response_model=LessonsOut)
async def lessons(
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> LessonsOut:
    return await read_lessons(session, garden, now)


@router.get("/harvests", response_model=HarvestsOut)
async def harvests(
    garden: Garden = Depends(current_garden), session: AsyncSession = Depends(get_session)
) -> HarvestsOut:
    return await read_harvests(session, garden)


@router.get("/photos", response_model=PhotosOut)
async def photos(
    offset: Annotated[int, Query(ge=0, le=2**31 - 1)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 60,
    plant: RowId | None = None,
    pot: RowId | None = None,
    area: RowId | None = None,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> PhotosOut:
    return await read_photos(session, garden, offset, limit, plant, pot, area)


@router.post("/plants/{plant_id}/symptoms", response_model=SymptomOut)
async def look_closer(
    body: SymptomIn,
    plant: Plant = Depends(get_plant),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> SymptomOut:
    log_id = await add_log(
        session, garden, now, pot_id=plant.pot_id, plant_id=plant.id, action=LogAction.noticed, note=body.symptom
    )
    fed = (await last_fed(session, garden, [plant])).get(plant.pot_id)
    thread = noticed(plant, body.symptom, garden_today(garden.timezone, now), fed)
    result = SymptomOut(log_id=log_id, **thread.model_dump())
    await session.commit()
    logger.info(
        "[look_closer] plant=%s symptom=%s log=%s check_back_on=%s",
        plant.id, body.symptom, result.log_id, result.check_back_on,
    )
    return result


# A harvest is counted, never paid: coins come only from quests, and how many fruit a pick took changes nothing.
# Every harvest queues on the pot and reads the plant again under its lock, so none is logged for a plant that has gone.
# Harvesting the lot ends the plant in the same transaction as its log, so the planting is counted and its squares
# freed once.
@router.post("/plants/{plant_id}/picked", response_model=PickedOut)
async def pick(
    body: PickIn | None = None,
    plant: Plant = Depends(get_plant),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> PickedOut:
    body = body or PickIn()
    kind = harvest_of(plant.care_profile.category, plant.care_profile.catalogue_key)
    if kind is None:
        raise HTTPException(409, "Nothing is harvested from this plant.")
    area = await session.scalar(select(Area.kind).join(Pot).where(Pot.id == plant.pot_id))
    if harvest_now(plant, area in UNDER_GLASS, garden_today(garden.timezone, now), garden.latitude) is None:
        raise HTTPException(409, f"There is nothing to harvest from the {plant.name} today.")
    if body.lot and not ends_with_harvest(plant.care_profile.category, plant.care_profile.catalogue_key):
        raise HTTPException(409, "This plant grows on after its harvest.")
    if body.count is not None and (body.lot or kind is not Harvest.pick):
        raise HTTPException(422, "Only fruit picked one harvest at a time is counted.")
    await lock_pot(session, plant.pot_id)
    if body.lot:
        await remove_plant(session, plant, "removed", now)
    elif await session.scalar(select(Plant.removed_at).where(Plant.id == plant.id)) is not None:
        raise HTTPException(404, "Plant not found.")
    # A pick is undone from History as an answer is. Harvesting the lot ended the plant, so it is not.
    fields = {"pot_id": plant.pot_id, "plant_id": plant.id, "action": LogAction.picked, "amount": body.count}
    if body.lot:
        log_id = await add_log(session, garden, now, **fields)
    else:
        log_id = await add_answer(session, garden, now, now, {}, **fields)
    story = (await stories(session, garden, [plant], now))[plant.id]
    parent, children = await family(session, garden, plant)
    harvests = story.totals.harvests
    said = f"{body.count} picked" if body.count else f"{harvests} {'harvest' if harvests == 1 else 'harvests'} so far"
    result = PickedOut(
        log_id=log_id,
        harvests=harvests,
        picked=story.totals.picked,
        milestone=celebrated_by(story, log_id),
        finished=body.lot,
        message=f"{plant.name}: {'the whole crop harvested' if body.lot else said}.",
    )
    await session.commit()
    logger.info(
        "[picked] plant=%s log=%s harvests=%s count=%s milestone=%s finished=%s",
        plant.id, log_id, result.harvests, body.count, result.milestone, body.lot,
    )
    return result


# How many a pick took can be said or corrected later from the pot's History, and cleared again. It pays nothing.
@router.patch("/picked/{log_id}", status_code=204)
async def set_amount(
    log_id: RowId,
    body: AmountIn,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
) -> None:
    log = await session.scalar(
        select(CareLog).where(CareLog.id == log_id, CareLog.garden_id == garden.id, CareLog.action == LogAction.picked)
    )
    if log is None:
        raise HTTPException(404, "Harvest not found.")
    plant = (
        await session.execute(
            select(CareProfile.category, CareProfile.catalogue_key, Plant.removed_at)
            .join(Plant)
            .where(Plant.id == log.plant_id)
        )
    ).one_or_none()
    if plant is None or not countable(*plant, log.created_at):
        raise HTTPException(409, "Only fruit picked one harvest at a time is counted.")
    log.amount = body.count
    await refuse_overdrawn(session, garden)
    await session.commit()
    logger.info("[picked] log=%s count=%s", log_id, body.count)


@router.post("/plants/{plant_id}/journal/seen", status_code=204)
async def mark_journal_seen(
    plant: Plant = Depends(get_plant),
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> None:
    today = garden_today(garden.timezone, now)
    await session.execute(update(Plant).where(Plant.id == plant.id).values(journal_seen_on=today))
    await session.commit()
    logger.info("[journal] plant=%s day=%s seen", plant.id, today)


@router.get("/almanac/sowing", response_model=SowingCalendarOut)
async def sowing_calendar(
    plan: Annotated[Key | None, Query(max_length=80)] = None,
    garden: Garden = Depends(current_garden),
    session: AsyncSession = Depends(get_session),
    now: datetime = Depends(get_now),
) -> SowingCalendarOut:
    planned = catalogue_entry(plan) if plan else None
    if planned and not (planned.growth and planned.growth.germinate_days):
        raise HTTPException(422, "The catalogue has no sowing timings for that plant.")
    return await read_sowing_calendar(session, garden, now, planned)
