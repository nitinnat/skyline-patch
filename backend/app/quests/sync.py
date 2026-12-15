import logging
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import asdict, dataclass
from datetime import date, datetime

import httpx
from sqlalchemy import and_, case, func, literal_column, or_, select, text, tuple_, update
from sqlalchemy.dialects.postgresql import distinct_on, insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.beds.rules import emerged_on, with_beds
from app.beds.store import bed_facts, planting_starts
from app.catalogue import Entry
from app.catalogue import get as catalogue_entry
from app.catalogue.harvest import harvest_now, leafless
from app.clock import garden_today
from app.garden.climate import typical_means
from app.garden.deps import LIVE_PLANTS
from app.garden.growth_model import Outlook, outlook
from app.garden.service import lock_quest_writes, lock_quests
from app.greenhouse.view import expected_sprouts
from app.models import Area, AreaKind, CareLog, Garden, LogAction, Plant, Pot, Quest, QuestKind, QuestStatus, Stage
from app.quests.rules import PlantFacts, PotFacts, Weather, generate_quests
from app.weather.client import DayWeather
from app.weather.figures import Coming
from app.weather.service import coming_weather, get_weather, stored_days

logger = logging.getLogger(__name__)

Span = tuple[date, date | None]
WETTINGS = (LogAction.watered, LogAction.soil_wet)
MOVES = (LogAction.sheltered, LogAction.unsheltered)
CHECKED_BACK = (LogAction.looked_better, LogAction.looked_same, LogAction.looked_worse)
STAGE_LOGS = (LogAction.grew, LogAction.stage_changed)
MOVE_QUESTS = (QuestKind.protect, QuestKind.bring_out)
REWORDED = (QuestKind.protect, QuestKind.water)
LOOK_IN_SLOT = ["garden_id", "day"]
# The two unique indexes on quests: one row per kind, pot and day, and one Look in a day.
SLOTS = ((["garden_id", "day", "kind", "pot_id"], "kind != 'look_in'"), (LOOK_IN_SLOT, "kind = 'look_in'"))
RETARGETED = ("pot_id", "plant_id", "reason", "reward_coins", "check_back", "cause", "forecast")
# Pots out of the weather: in a cottage room, or in a greenhouse seed tray.
UNDER_GLASS = (AreaKind.indoor, AreaKind.nursery)


@dataclass(frozen=True)
class Synced:
    today: date
    weather: dict[date, DayWeather]
    pots: list[PotFacts]
    coming: Coming | None = None


def sheltered_spans(
    moves: Iterable[tuple[LogAction, date]], sheltered: bool, created_on: date, today: date
) -> tuple[Span, ...]:
    """`moves` are the pot's sheltered and unsheltered log rows in time order. The log speaks for the past and the
    flag for today: a sheltered pot always ends inside, since it was made if the log does not say when, and a pot
    that is out never does."""
    spans: list[Span] = []
    for action, day in moves:
        inside = bool(spans) and spans[-1][1] is None
        if action is LogAction.sheltered and not inside:
            spans.append((day, None))
        elif action is LogAction.unsheltered and inside:
            spans[-1] = (spans[-1][0], day)
    inside = bool(spans) and spans[-1][1] is None
    if sheltered and not inside:
        spans.append((created_on, None))
    elif inside and not sheltered:
        spans[-1] = (spans[-1][0], today)
    return tuple(spans)


async def load_pot_facts(
    session: AsyncSession, garden: Garden, today: date, weather: Weather, growth: bool = True
) -> list[PotFacts]:
    """Every date is a garden date and none is after `today`. A plant's growth outlook runs from the day its stage
    was last set, else the day it was planted; indoors the weather outside does not slow it. Outdoors it grows
    through every day of weather the garden has stored, and a day with none grows as the garden's typical weather
    for it allows, once the garden has any weather to go on. A garden that moved has only the weather since its
    move to go on, as the days before it were recorded at another place. A reader with no use for the growth
    outlooks leaves them out with `growth`."""

    def day_of(at: datetime) -> date:
        return min(garden_today(garden.timezone, at), today)

    logged = CareLog.garden_id == garden.id
    latest = {
        (row.pot_id, row.action): day_of(row.at)
        for row in await session.execute(
            select(CareLog.pot_id, CareLog.action, func.max(CareLog.created_at).label("at"))
            .where(logged, CareLog.action.in_(WETTINGS))
            .group_by(CareLog.pot_id, CareLog.action)
        )
    }
    moves = defaultdict(list)
    for row in await session.execute(
        select(CareLog.pot_id, CareLog.action, CareLog.created_at)
        .where(logged, CareLog.action.in_(MOVES))
        .order_by(CareLog.created_at, CareLog.id)
    ):
        moves[row.pot_id].append((row.action, day_of(row.created_at)))
    # A plant's thread is open while its latest look closer has no check back after it.
    noticed = {
        row.plant_id: (day_of(row.created_at), row.note)
        for row in await session.execute(
            select(CareLog.plant_id, CareLog.action, CareLog.note, CareLog.created_at)
            .where(logged, CareLog.plant_id.is_not(None), CareLog.action.in_((LogAction.noticed, *CHECKED_BACK)))
            .order_by(CareLog.plant_id, CareLog.created_at.desc(), CareLog.id.desc())
            .ext(distinct_on(CareLog.plant_id))
        )
        if row.action is LogAction.noticed
    }
    staged = {
        row.plant_id: day_of(row.at)
        for row in await session.execute(
            select(CareLog.plant_id, func.max(CareLog.created_at).label("at"))
            .where(logged, CareLog.plant_id.is_not(None), CareLog.action.in_(STAGE_LOGS))
            .group_by(CareLog.plant_id)
        )
    }

    started = await planting_starts(session, garden)
    since = garden.moved_on or date.min
    recorded = (
        await stored_days(session, garden, since, today) | {day: weather[day] for day in weather if day >= since}
        if growth
        else {}
    )
    typical = typical_means(recorded, garden.latitude) if recorded or garden.moved_on else None

    def growth_outlook(plant: Plant, pot: Pot, indoor: bool, entry: Entry | None) -> Outlook | None:
        growth = entry and entry.growth
        planting = started.get(plant.id)
        emerged = planting and min(emerged_on(planting, growth), today)
        return outlook(
            growth,
            plant.stage,
            staged.get(plant.id) or emerged or day_of(plant.created_at or pot.created_at),
            today,
            {} if indoor else recorded,
            plant.care_profile.min_temp_f,
            garden.latitude < 0,
            None if indoor else typical,
        )

    sprouts = await expected_sprouts(session, garden, today)

    def plant_facts(plant: Plant, pot: Pot, indoor: bool) -> PlantFacts:
        key = plant.care_profile.catalogue_key
        entry = catalogue_entry(key) if key else None
        winter = leafless(key, indoor, today, garden.latitude, plant.id)
        return PlantFacts(
            id=plant.id,
            name=plant.name,
            stage=plant.stage,
            water_interval_days=plant.care_profile.water_interval_days,
            min_temp_f=plant.care_profile.min_temp_f,
            max_temp_f=plant.care_profile.max_temp_f,
            max_wind_mph=plant.care_profile.max_wind_mph,
            last_looked_on=plant.last_looked_on and min(plant.last_looked_on, today),
            light=plant.care_profile.light,
            noticed=noticed.get(plant.id),
            outlook=growth_outlook(plant, pot, indoor, entry) if growth else None,
            sprouts_on=sprouts.get(plant.id),
            bare=winter and plant.stage is not Stage.dormant,
            harvest=harvest_now(plant, indoor, today, garden.latitude),
        )

    pots = await session.execute(
        select(Pot, Area.sun, Area.rain_reaches, Area.kind)
        .join(Area)
        .where(Area.garden_id == garden.id, Area.removed_at.is_(None), Pot.removed_at.is_(None))
        .order_by(Pot.id)
        .options(LIVE_PLANTS)
    )
    return [
        PotFacts(
            id=pot.id,
            size=pot.size,
            sheltered=pot.sheltered,
            interval_factor=pot.interval_factor,
            sun=sun,
            rain_reaches=rain_reaches,
            plants=tuple(plant_facts(plant, pot, kind in UNDER_GLASS) for plant in pot.plants),
            last_watered_on=latest.get((pot.id, LogAction.watered)),
            last_soil_wet_on=latest.get((pot.id, LogAction.soil_wet)),
            created_on=day_of(pot.created_at),
            sheltered_spans=sheltered_spans(moves[pot.id], pot.sheltered, day_of(pot.created_at), today),
            indoor=kind in UNDER_GLASS,
            tray=kind is AreaKind.nursery,
        )
        for pot, sun, rain_reaches, kind in pots
    ]


async def sync_quests(session: AsyncSession, garden: Garden, now: datetime, http: httpx.AsyncClient) -> Synced:
    """Leaves the commit to the caller, which commits before taking any pot or plant lock. The weather and the facts
    are read before anything is written, so a slow fetch holds no lock. Then syncs write one at a time, and each locks
    every quest row it may write in `lock_quests` order before writing any, as the actions that lock several do: the
    statements below lock rows in no order of their own, and the upsert locks every conflicting row, even one it does
    not change. Only a sync adds quests, so the rows it adds itself are the only ones it locks later.

    A Protect or Bring back out quest follows the forecast through the day: it is withdrawn when the rules stop
    asking for it and reopened when they ask again. Both unique indexes cover every status, so a kind and pot has
    one row a day: the insert below never adds a second one beside a withdrawn or done quest, and reopening only
    ever turns an expired row back to open, so a quest is paid at most once. An open Protect or Water quest's reason
    is rewritten from the latest facts, so it never quotes the morning's figures beside the afternoon's, and a quest
    drafted before an update to the rules takes their new wording. A quest that expired because its plant
    was removed is retargeted to the plant the rules now pick, so the slot it holds is not lost for the day. If an
    undo had reopened it after it paid, a Look in now asks about another plant and pays again; a pot's quest asks
    for the same care of the same pot and stays paid. A paid quest keeps its reward when it is reworded or
    retargeted, so the reward of a paid quest is always what it paid.

    An open Water quest stays payable all day, even when a forecast later in the day gives the pot a Rest marker:
    it was asked for in the morning, and withdrawing a reward the owner may already be acting on would feel like a
    penalty. Watering a resting pot with no open quest still earns nothing."""
    today = garden_today(garden.timezone, now)
    weather = await get_weather(session, garden, now, http)
    coming = await coming_weather(session, garden, now)
    pots = await load_pot_facts(session, garden, today, weather)
    drafts = with_beds(
        generate_quests(pots, weather, today, coming), pots, await bed_facts(session, garden), weather, today
    )
    await lock_quest_writes(session, garden.id)
    await lock_quests(session, Quest.garden_id == garden.id, or_(Quest.status == QuestStatus.open, Quest.day == today))
    removed = select(Plant.id).where(Plant.removed_at.is_not(None))
    expired = await session.execute(
        update(Quest)
        .where(Quest.garden_id == garden.id, Quest.status == QuestStatus.open)
        .where(or_(Quest.day < today, Quest.plant_id.in_(removed)))
        .values(status=QuestStatus.expired)
        .execution_options(synchronize_session=False)
    )
    todays_moves = (
        update(Quest)
        .where(Quest.garden_id == garden.id, Quest.day == today, Quest.kind.in_(MOVE_QUESTS))
        .execution_options(synchronize_session=False)
    )
    asked = tuple_(Quest.kind, Quest.pot_id).in_([(draft.kind, draft.pot_id) for draft in drafts])
    withdrawn = await session.execute(
        todays_moves.where(Quest.status == QuestStatus.open, ~asked).values(status=QuestStatus.expired)
    )
    reopened = await session.execute(
        todays_moves.where(Quest.status == QuestStatus.expired, asked, Quest.plant_id.not_in(removed))
        .values(status=QuestStatus.open)
    )
    kept_paid = and_(Quest.paid, or_(Quest.status == QuestStatus.open, Quest.kind != QuestKind.look_in))
    written = []
    for keys, where in SLOTS:
        rows = [
            {"garden_id": garden.id, "day": today, **asdict(draft)}
            for draft in drafts
            if (draft.kind is QuestKind.look_in) == (keys == LOOK_IN_SLOT)
        ]
        if rows:
            upsert = insert(Quest).values(rows)
            result = await session.execute(
                upsert.on_conflict_do_update(
                    index_elements=keys,
                    index_where=text(where),
                    set_={
                        **{name: upsert.excluded[name] for name in RETARGETED},
                        "status": QuestStatus.open,
                        "reward_coins": case((kept_paid, Quest.reward_coins), else_=upsert.excluded.reward_coins),
                        "paid": kept_paid,
                    },
                    where=or_(
                        and_(Quest.status == QuestStatus.expired, Quest.plant_id.in_(removed)),
                        and_(
                            Quest.status == QuestStatus.open,
                            Quest.kind.in_(REWORDED),
                            or_(
                                Quest.reason != upsert.excluded.reason,
                                Quest.cause.is_distinct_from(upsert.excluded.cause),
                            ),
                        ),
                    ),
                ).returning(literal_column("xmax = 0"))
            )
            written += result.scalars().all()
    logger.info(
        "[sync_quests] garden=%s day=%s weather_days=%s drafts=%s inserted=%s retargeted=%s expired=%s withdrawn=%s "
        "reopened=%s",
        garden.id, today, len(weather), len(drafts), sum(written), len(written) - sum(written), expired.rowcount,
        withdrawn.rowcount, reopened.rowcount,
    )
    return Synced(today, weather, pots, coming)
