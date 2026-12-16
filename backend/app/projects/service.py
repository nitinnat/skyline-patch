import logging
from datetime import date, datetime

from fastapi import HTTPException
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.beds.rules import Start
from app.catalogue import get
from app.clock import garden_today
from app.farm.broods import Brood
from app.farm.catalogue import LANDMARK_FOR
from app.farm.landmarks import grant_landmark, raise_pavilion
from app.farm.sketches import Sketch
from app.farm.visitors import VISITORS
from app.hive.models import Hive
from app.journal.service import stories
from app.kitchen.models import PantryItem
from app.models import (
    Area, CareLog, CareProfile, Garden, LandPlot, Limit, LogAction, OwnedDecoration, Plant, Pot, Quest, QuestKind,
    QuestStatus, Sighting, Stage,
)
from app.projects.catalogue import PROJECTS, Project
from app.projects.models import ProjectClaim
from app.projects.progress import Facts, Status, seasons_kept, status
from app.projects.schemas import ClaimOut, GardenYearOut, ProjectOut, SeasonKept, StepOut
from app.quests.actions import close_and_pay
from app.season import Season
from app.trials.growth import finished_on
from app.trials.models import TrialPlanting, TrialRecord
from app.workshop.models import Frame
from app.workshop.rack_models import DriedPiece

logger = logging.getLogger(__name__)

HARVESTED = ("first_fruit", "first_harvest")
RAISED = (
    "The pavilion's footings are down.", "The pavilion's frame is up.", "The pavilion has its roof.",
    "The garden pavilion is finished.",
)
FLEDGLING = "_fledgling"
LOGGED = (
    LogAction.picked, LogAction.sown, LogAction.sprouted, LogAction.potted_up, LogAction.planted_out, LogAction.seed_saved,
)


async def read_facts(session: AsyncSession, garden: Garden, now: datetime) -> Facts:
    """Everything the projects count, removed plants included: what they gave stays given."""
    plants = (
        await session.scalars(
            select(Plant).join(Pot).join(Area).where(Area.garden_id == garden.id)
            .options(selectinload(Plant.care_profile))
        )
    ).all()
    told = await stories(session, garden, plants, now)
    milestones = [(plant, milestone) for plant in plants for milestone in told[plant.id].milestones]
    sightings = await session.execute(
        select(Sighting.kind, Sighting.first_seen_at).where(
            Sighting.garden_id == garden.id, Sighting.first_seen_at.is_not(None)
        )
    )
    frosts = await session.scalars(
        select(Quest.day).distinct().where(
            Quest.garden_id == garden.id, Quest.kind == QuestKind.protect, Quest.cause == Limit.cold,
            Quest.status == QuestStatus.done, Quest.answer == "done",
        )
    )
    logs = await session.execute(
        select(CareLog.plant_id, CareProfile.category, CareLog.action, CareLog.created_at)
        .join(Plant, CareLog.plant_id == Plant.id).join(CareProfile)
        .where(CareLog.garden_id == garden.id, or_(
            CareLog.action.in_(LOGGED), and_(CareLog.action == LogAction.grew, CareLog.note == Stage.blooming),
        ))
    )
    met = [(kind, garden_today(garden.timezone, seen)) for kind, seen in sightings]
    raised = await session.scalars(
        select(Brood.emerged_on).where(Brood.garden_id == garden.id, Brood.emerged_on.is_not(None))
    )
    meadows = await session.scalars(
        select(LandPlot.sown_on).where(LandPlot.garden_id == garden.id, LandPlot.sown_on.is_not(None))
    )
    trials = await session.scalars(
        select(TrialPlanting).join(OwnedDecoration, TrialPlanting.decoration_id == OwnedDecoration.id)
        .where(OwnedDecoration.garden_id == garden.id)
    )
    records = await session.scalars(select(TrialRecord).where(TrialRecord.garden_id == garden.id))
    sketches = await session.execute(
        select(Sketch.act, Sketch.seen_at, Sketch.precip_in).where(Sketch.garden_id == garden.id)
    )
    frames = await session.scalars(select(Frame.made_on).where(Frame.garden_id == garden.id))
    dried = await session.execute(select(DriedPiece.kind, DriedPiece.made_on).where(DriedPiece.garden_id == garden.id))
    today = garden_today(garden.timezone, now)
    # A trial still in the bed counts once it reaches harvest age, an ended one if it reached it before it was ended.
    finished = (
        (finished_on(entry, Start(trial.sown_on, trial.planted_out_on)), until)
        for trial, until in [*((trial, today) for trial in trials), *((record, record.ended_on) for record in records)]
        if (entry := get(trial.catalogue_key)) and entry.growth
    )
    return Facts(
        latitude=garden.latitude,
        harvests=tuple((plant.id, plant.care_profile.category, m.day) for plant, m in milestones if m.kind in HARVESTED),
        flowers=tuple((plant.id, m.day) for plant, m in milestones if m.kind == "first_flower"),
        met=tuple((VISITORS[kind], day) for kind, day in met),
        placed=await session.scalar(
            select(func.count()).where(OwnedDecoration.garden_id == garden.id, OwnedDecoration.x.is_not(None))
        ),
        jars=tuple(await session.execute(
            select(PantryItem.method, PantryItem.made_on).where(PantryItem.garden_id == garden.id)
        )),
        frost_nights=frozenset(frosts),
        logs=tuple((plant, category, action, garden_today(garden.timezone, at)) for plant, category, action, at in logs),
        meadows=tuple(meadows),
        trials=tuple(day for day, until in finished if day and day <= until),
        sketches=tuple((act, garden_today(garden.timezone, at), rain) for act, at, rain in sketches),
        made=(*(("frame", day) for day in frames), *dried),
        raised=tuple(raised),
        fledged=tuple(day for kind, day in met if kind.endswith(FLEDGLING)),
        honey_jars=await session.scalar(select(Hive.jars).where(Hive.garden_id == garden.id)) or 0,
    )


async def claimed_on(session: AsyncSession, garden: Garden) -> dict[tuple[str, int | None], date]:
    claims = await session.execute(
        select(ProjectClaim.key, ProjectClaim.year, ProjectClaim.claimed_on).where(ProjectClaim.garden_id == garden.id)
    )
    return {(key, year): on for key, year, on in claims}


async def garden_year(session: AsyncSession, garden: Garden) -> GardenYearOut:
    kept = seasons_kept(await claimed_on(session, garden))
    return GardenYearOut(stage=len(kept), seasons=[SeasonKept(season=season, kept_on=kept.get(season)) for season in Season])


def project_out(project: Project, state: Status, claimed: date | None) -> ProjectOut:
    return ProjectOut(
        key=project.key,
        name=project.name,
        blurb=project.blurb,
        season=project.season,
        purse=project.purse,
        steps=[StepOut(label=step.label, have=have, need=need) for step, (have, need) in zip(project.steps, state.steps, strict=True)],
        complete=state.complete,
        claimed=claimed is not None,
        claimed_on=claimed,
        in_season=state.in_season,
    )


async def list_projects(session: AsyncSession, garden: Garden, now: datetime) -> list[ProjectOut]:
    facts, claims = await read_facts(session, garden, now), await claimed_on(session, garden)
    today = garden_today(garden.timezone, now)
    states = {key: status(project, facts, today) for key, project in PROJECTS.items()}
    return [project_out(project, states[key], claims.get((key, states[key].year))) for key, project in PROJECTS.items()]


async def claim_project(session: AsyncSession, garden: Garden, key: str, now: datetime) -> ClaimOut:
    """Pays the purse through a quest of the project's own, closed at once, so the coins and the experience rise on the
    one path every quest takes. The garden row is locked first, so a second claim waits and finds the first."""
    project = PROJECTS.get(key)
    if project is None:
        raise HTTPException(404, "Project not found.")
    await session.execute(select(Garden.id).where(Garden.id == garden.id).with_for_update())
    today = garden_today(garden.timezone, now)
    state = status(project, await read_facts(session, garden, now), today)
    if (key, state.year) in await claimed_on(session, garden):
        raise HTTPException(409, "This project is already claimed.")
    if not state.complete:
        raise HTTPException(409, "This project is not finished yet.")
    session.add(ProjectClaim(garden_id=garden.id, key=key, year=state.year, claimed_on=today))
    quest = Quest(garden_id=garden.id, day=today, kind=QuestKind.project, reason=project.name,
                  reward_coins=project.purse)
    session.add(quest)
    await session.flush()
    earned, coins, xp = await close_and_pay(session, garden, quest, "claimed", now)
    if key in LANDMARK_FOR:
        await grant_landmark(session, garden, key)
    message = f"{project.name} done. +{earned} coins."
    if project.season:
        stage = len(seasons_kept(await claimed_on(session, garden)))
        if await raise_pavilion(session, garden, stage):
            message += f" {RAISED[stage - 1]}"
    logger.info("[claim_project] garden=%s key=%s purse=%s year=%s quest=%s", garden.id, key, earned, state.year,
                quest.id)
    return ClaimOut(
        coins_earned=earned, coins=coins, xp_earned=earned, xp=xp, message=message,
        project=project_out(project, state, today),
    )
