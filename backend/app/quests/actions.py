import logging
from collections.abc import Sequence
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import ColumnElement, Row, Select, and_, case, delete, func, literal, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.catalogue.harvest import Harvest, harvest_of
from app.clock import garden_today
from app.garden.service import lock_quests
from app.journal.service import owned_logs
from app.kitchen.larder import refuse_overdrawn
from app.models import (
    AnswerUndo, CareLog, CareProfile, Category, Garden, LogAction, Plant, Pot, Quest, QuestKind, QuestStatus,
)
from app.quests.economy import EARLY_WATER_NUDGE, MAX_FACTOR, MIN_FACTOR, SOIL_WET_NUDGE
from app.quests.photos import MEDIA_URL, photo_url
from app.quests.rules import DAY, rest_reason
from app.quests.schemas import (
    ActionOut, AnsweredOut, AnswerAllOut, CompleteIn, FedOut, HistoryEntry, NotedOut, PotPhotoOut, UndoOut,
    WaterAllIn, WaterIn,
)
from app.quests.sync import MOVES, WETTINGS, Synced

logger = logging.getLogger(__name__)

DUPLICATE_WINDOW = timedelta(seconds=10)
EARLIER_DAYS = 6
PAID = "Nice work. +{} coins."
PAID_FOR_ANSWER = {
    "soil_wet": "Good check. +{} coins. I'll wait longer next time.",
    "something_off": "Thanks for looking. +{} coins. Let's look closer.",
    "better": "Lovely, glad it's perking up. +{} coins.",
    "same": "Thanks for checking. +{} coins. Let's look closer.",
    "worse": "Thanks for checking. +{} coins. Let's look closer.",
}
NOTE_SAVED = "Thanks for looking. +{} coins. Your note is saved."
LOGGED = "Logged."
PAID_EARLIER = "Logged. This quest paid its coins earlier."
# By how many quests the undo reopened: none, one, or more.
UNDONE = (
    "Undone.",
    "Undone. The quest is open again, and its coins stay yours.",
    "Undone. The quests are open again, and their coins stay yours.",
)
NOTE_KEPT = " Your note is kept."
ALREADY_UNDONE = "That was already undone."
MOIST = "Logged. The soil was probably still moist, so no coins this time."
UNASKED = "Logged. No quest asked for this, so no coins this time."
WATERED_ON = "Logged as watered {}."
FED = "Logged as fed {}."
ANSWERS = {
    QuestKind.water: {"watered": LogAction.watered},
    QuestKind.protect: {"done": LogAction.sheltered},
    QuestKind.bring_out: {"done": LogAction.unsheltered},
    QuestKind.look_in: {"looks_good": LogAction.looked_ok, "something_off": LogAction.looked_off},
}
# What answering them all says for each kind, and what it says when none is left open.
ANSWER_ALL = {
    QuestKind.protect: (CompleteIn(answer="done"), "Nothing left to shelter."),
    QuestKind.water: (WaterIn(answer="watered"), "Nothing left to water."),
}
CHECK_BACK = {"better": LogAction.looked_better, "same": LogAction.looked_same, "worse": LogAction.looked_worse}
LOOKS = (*ANSWERS[QuestKind.look_in].values(), *CHECK_BACK.values())
# Each answer writes one fact, so an answer can be undone until a later entry of the pot writes the same one.
FACTS = (WETTINGS, MOVES, LOOKS)
POT_FACTS = ("interval_factor", "sheltered")


def answers_for(quest: Quest) -> dict[str, LogAction]:
    return CHECK_BACK if quest.check_back else ANSWERS[quest.kind]


async def close_and_pay(
    session: AsyncSession, garden: Garden, quest: Quest, answer: str, now: datetime
) -> Row[tuple[int, int, int]]:
    """The only place coins and experience are added. The caller holds the row lock on an open quest, so it is paid
    once, and the balance and experience returned are the ones the database computed. A quest that an undo reopened
    has paid already: it closes again and earns nothing, so the first of the three returned is what was earned."""
    earned = 0 if quest.paid else quest.reward_coins
    quest.status = QuestStatus.done
    quest.answer = answer
    quest.completed_at = now
    quest.paid = True
    return (
        await session.execute(
            update(Garden)
            .where(Garden.id == garden.id)
            .values(coins=Garden.coins + earned, xp=Garden.xp + earned)
            .returning(literal(earned), Garden.coins, Garden.xp)
            .execution_options(synchronize_session=False)
        )
    ).one()


async def add_log(session: AsyncSession, garden: Garden, now: datetime, **fields) -> int:
    log = CareLog(garden_id=garden.id, created_at=now, **fields)
    session.add(log)
    await session.flush()
    return log.id


async def add_answer(session: AsyncSession, garden: Garden, now: datetime, at: datetime, replaced: dict, **fields) -> int:
    """An answer's care log row, with what the answer `replaced`. `at` is when the care was done, and `now` when it
    was answered, which is what an undo goes by."""
    log_id = await add_log(session, garden, at, **fields)
    session.add(AnswerUndo(log_id=log_id, garden_id=garden.id, answered_at=now, **replaced))
    return log_id


def care_at(garden: Garden, today: date, on: date, now: datetime, care: str) -> datetime:
    """Use the end of an earlier garden day so plants added that day share the pot's care in their journals."""
    if not today - EARLIER_DAYS * DAY <= on <= today:
        raise HTTPException(422, f"A {care} can be logged for today or up to {EARLIER_DAYS} days back.")
    return now if on == today else datetime.combine(on, time.max, ZoneInfo(garden.timezone))


def on_day(garden: Garden, on: date) -> ColumnElement[bool]:
    zone = ZoneInfo(garden.timezone)
    start, end = (datetime.combine(day, time(), zone) for day in (on, on + DAY))
    return and_(CareLog.created_at >= start, CareLog.created_at < end)


def earlier(on: date, today: date) -> str:
    return "today" if on == today else "yesterday" if on == today - DAY else f"on {on:%A}"


def watered_at(garden: Garden, today: date, on: date, now: datetime) -> tuple[datetime, ColumnElement[bool]]:
    at = care_at(garden, today, on, now, "watering")
    if on == today:
        return at, and_(CareLog.action.in_(WETTINGS), CareLog.created_at >= now - DUPLICATE_WINDOW)
    return at, and_(CareLog.action == LogAction.watered, on_day(garden, on))


async def planted_since(session: AsyncSession, pot_ids: Select | list[int]) -> datetime | None:
    """The latest of the pots' first live plants, or None when none has a plant."""
    first = (
        select(func.min(func.coalesce(Plant.created_at, Pot.created_at)).label("at"))
        .select_from(Plant)
        .join(Pot)
        .where(Plant.pot_id.in_(pot_ids), Plant.removed_at.is_(None))
        .group_by(Plant.pot_id)
        .subquery()
    )
    return await session.scalar(select(func.max(first.c.at)))


def check_planted_by(garden: Garden, planted: datetime, on: date) -> None:
    if garden_today(garden.timezone, planted) > on:
        raise HTTPException(422, "That day is before the plant was added.")


async def water_pot(
    session: AsyncSession, garden: Garden, synced: Synced, pot_id: int, body: WaterIn, now: datetime
) -> ActionOut:
    facts = next((pot for pot in synced.pots if pot.id == pot_id), None)
    if facts is None:
        raise HTTPException(404, "Pot not found.")
    if not facts.plants:
        raise HTTPException(409, "This pot has no plant.")
    on = body.on or synced.today
    at, repeat = watered_at(garden, synced.today, on, now)
    # Taps on one pot queue on its row, so the second of two at once finds the first one's log below. The lock is
    # FOR NO KEY UPDATE: a plain FOR UPDATE would block another action's care log insert, which key-share locks the
    # pot it references, and deadlock with it once both reach the garden's coins.
    factor = await session.scalar(
        select(Pot.interval_factor).where(Pot.id == pot_id, Pot.removed_at.is_(None)).with_for_update(key_share=True)
    )
    if factor is None:
        raise HTTPException(404, "Pot not found.")
    # Removing a plant takes this lock too, so the pot's plants are counted as they are now, not as sync saw them.
    planted = await planted_since(session, [pot_id])
    if planted is None:
        raise HTTPException(409, "This pot has no plant.")
    if on < synced.today:
        check_planted_by(garden, planted, on)
    duplicate = await session.scalar(
        select(CareLog.id)
        .where(CareLog.pot_id == pot_id, repeat)
        .order_by(CareLog.created_at.desc(), CareLog.id.desc())
        .limit(1)
    )
    balance = select(Garden.coins, Garden.xp).where(Garden.id == garden.id)
    if duplicate is not None:
        logger.info("[water] pot=%s answer=%s duplicate_of=%s", pot_id, body.answer, duplicate)
        coins, xp = (await session.execute(balance)).one()
        return ActionOut(
            log_id=duplicate, can_undo=await can_undo(session, garden, duplicate, now), coins_earned=0, coins=coins,
            xp_earned=0, xp=xp, message=LOGGED,
        )
    # An open Water quest pays even after a Rest marker appeared later the same day; see `sync_quests`.
    quest = await session.scalar(
        select(Quest)
        .where(Quest.garden_id == garden.id, Quest.pot_id == pot_id, Quest.day == synced.today)
        .where(Quest.kind == QuestKind.water, Quest.status == QuestStatus.open)
        .with_for_update()
    )
    nudged, earned, message = factor, 0, LOGGED
    if quest is not None:
        earned, coins, xp = await close_and_pay(session, garden, quest, body.answer, now)
        message = PAID_FOR_ANSWER.get(body.answer, PAID).format(earned) if earned else PAID_EARLIER
        if body.answer == "soil_wet":
            nudged = min(MAX_FACTOR, factor * SOIL_WET_NUDGE)
    else:
        coins, xp = (await session.execute(balance)).one()
        if on < synced.today:
            message = WATERED_ON.format(earlier(on, synced.today))
        elif body.answer == "watered" and rest_reason(facts, synced.weather, synced.today) is not None:
            message = MOIST
        elif body.answer == "watered":
            message = UNASKED
            if facts.last_watered_on not in (synced.today, synced.today - DAY):
                nudged = max(MIN_FACTOR, factor * EARLY_WATER_NUDGE)
    if nudged != factor:
        await session.execute(update(Pot).where(Pot.id == pot_id).values(interval_factor=nudged))
    log_id = await add_answer(
        session, garden, now, at, {"interval_factor": factor} if nudged != factor else {},
        pot_id=pot_id, quest_id=quest and quest.id, action=LogAction(body.answer), note=body.note,
    )
    result = ActionOut(
        log_id=log_id, can_undo=await can_undo(session, garden, log_id, now), coins_earned=earned, coins=coins,
        xp_earned=earned, xp=xp, message=message,
    )
    logger.info(
        "[water] pot=%s answer=%s on=%s quest=%s coins=%s xp=%s level=%s factor=%.2f",
        pot_id, body.answer, on, quest and quest.id, earned, earned, result.level, nudged,
    )
    return result


async def lock_pots(session: AsyncSession, pot_ids: Sequence[int]) -> None:
    """In id order, so two requests that each lock several pots never hold one the other waits for."""
    await session.execute(
        select(Pot.id).where(Pot.id.in_(pot_ids)).order_by(Pot.id).with_for_update(key_share=True)
    )


async def complete_quest(
    session: AsyncSession, garden: Garden, synced: Synced, quest_id: int, body: CompleteIn, now: datetime
) -> ActionOut:
    pot_id = await session.scalar(select(Quest.pot_id).where(Quest.id == quest_id, Quest.garden_id == garden.id))
    if pot_id is None:
        raise HTTPException(404, "Quest not found.")
    # The pot first, as removing a pot and watering it lock it: see `app.garden.service`.
    await lock_pots(session, [pot_id])
    quest = await session.scalar(
        select(Quest).where(Quest.id == quest_id).with_for_update().execution_options(populate_existing=True)
    )
    if quest.status is not QuestStatus.open:
        raise HTTPException(409, "This quest is already closed.")
    if quest.kind is QuestKind.water:
        raise HTTPException(409, "Answer water quests from the pot.")
    if body.answer not in answers_for(quest):
        raise HTTPException(422, "That answer does not fit this quest.")
    return await answer_quest(session, garden, synced, quest, body, now)


async def answer_all(
    session: AsyncSession,
    garden: Garden,
    synced: Synced,
    kind: QuestKind,
    now: datetime,
    *only: ColumnElement[bool],
    on: date | None = None,
) -> AnswerAllOut:
    """Every open quest of the kind today, each answered and paid as a single answer would be. The pots are locked
    before any quest, so a single answer that got its pot first has committed by the time its quest is read."""
    body, nothing = ANSWER_ALL[kind]
    todays = (
        select(Quest)
        .where(Quest.garden_id == garden.id, Quest.day == synced.today)
        .where(Quest.kind == kind, Quest.status == QuestStatus.open, *only)
    )
    at, repeat = watered_at(garden, synced.today, on or synced.today, now)
    pot_ids = list(await session.scalars(todays.with_only_columns(Quest.pot_id)))
    await lock_pots(session, pot_ids)
    todays = todays.where(Quest.pot_id.in_(pot_ids))
    if on is not None and on < synced.today:
        if (planted := await planted_since(session, todays.with_only_columns(Quest.pot_id))) is not None:
            check_planted_by(garden, planted, on)
        already_logged = select(CareLog.id).where(CareLog.pot_id == Quest.pot_id, repeat).exists()
        todays = todays.where(~already_logged)
    quests = await session.scalars(
        todays.order_by(Quest.pot_id).with_for_update().execution_options(populate_existing=True)
    )
    answered = [
        AnsweredOut(
            quest_id=quest.id,
            pot_id=quest.pot_id,
            result=await answer_quest(session, garden, synced, quest, body, now, at),
        )
        for quest in quests.all()
    ]
    earned = sum(row.result.coins_earned for row in answered)
    coins, xp = (await session.execute(select(Garden.coins, Garden.xp).where(Garden.id == garden.id))).one()
    result = AnswerAllOut(
        answered=answered,
        coins_earned=earned,
        coins=coins,
        xp_earned=earned,
        xp=xp,
        message=nothing if not answered else PAID.format(earned) if earned else LOGGED,
    )
    logger.info(
        "[answer_all] kind=%s day=%s quests=%s coins=%s xp=%s level=%s",
        kind, on or synced.today, [row.quest_id for row in answered], earned, earned, result.level,
    )
    return result


async def answer_all_water(
    session: AsyncSession, garden: Garden, synced: Synced, body: WaterAllIn, now: datetime
) -> AnswerAllOut:
    """Only the quests asked for. A pot whose last plant has gone is left out, as `water_pot` refuses it; the check
    runs after the pot locks, which removing a plant takes too. All of them are logged on the one day given."""
    live = select(Plant.id).where(Plant.pot_id == Quest.pot_id, Plant.removed_at.is_(None)).exists()
    return await answer_all(
        session, garden, synced, QuestKind.water, now, Quest.id.in_(body.quest_ids), live, on=body.on
    )


async def answer_quest(
    session: AsyncSession,
    garden: Garden,
    synced: Synced,
    quest: Quest,
    body: CompleteIn | WaterIn,
    now: datetime,
    at: datetime | None = None,
) -> ActionOut:
    """`at` is when the care was done, if earlier than the answer: the quest is still closed and paid now."""
    action = answers_for(quest)[body.answer]
    plant_id, replaced = None, {}
    if quest.kind is QuestKind.look_in:
        plant_id = quest.plant_id
        replaced = {"last_looked_on": await session.scalar(select(Plant.last_looked_on).where(Plant.id == plant_id))}
        await session.execute(update(Plant).where(Plant.id == plant_id).values(last_looked_on=synced.today))
    elif quest.kind is not QuestKind.water:
        inside = action is LogAction.sheltered
        if await session.scalar(select(Pot.sheltered).where(Pot.id == quest.pot_id)) is not inside:
            replaced = {"sheltered": not inside}
            await session.execute(update(Pot).where(Pot.id == quest.pot_id).values(sheltered=inside))
    earned, coins, xp = await close_and_pay(session, garden, quest, body.answer, now)
    log_id = await add_answer(
        session, garden, now, at or now, replaced,
        pot_id=quest.pot_id, plant_id=plant_id, quest_id=quest.id, action=action, note=body.note,
    )
    if not earned:
        message = PAID_EARLIER
    elif body.answer == "something_off" and body.note:
        message = NOTE_SAVED
    else:
        message = PAID_FOR_ANSWER.get(body.answer, PAID)
    result = ActionOut(
        log_id=log_id, can_undo=await can_undo(session, garden, log_id, now), coins_earned=earned, coins=coins,
        xp_earned=earned, xp=xp, message=message.format(earned),
    )
    logger.info(
        "[complete] quest=%s kind=%s answer=%s pot=%s plant=%s coins=%s xp=%s level=%s",
        quest.id, quest.kind, body.answer, quest.pot_id, quest.plant_id, earned, earned, result.level,
    )
    return result


Later = aliased(CareLog)


def day_start(garden: Garden, now: datetime) -> datetime:
    zone = ZoneInfo(garden.timezone)
    return datetime.combine(now.astimezone(zone).date(), time(), zone)


def superseded(start: datetime) -> ColumnElement[bool]:
    """A later entry of the same pot about the same fact, an answer or a cover put on by hand: undoing the earlier
    one would put back what the later one replaced. Later means written later, which the pot lock every entry takes
    orders by id, and done today: a watering logged for an earlier day replaces no pot fact, so it never stands in
    front of another entry."""
    same = or_(*(and_(CareLog.action.in_(fact), Later.action.in_(fact)) for fact in FACTS))
    later = and_(Later.id > CareLog.id, Later.created_at >= start)
    return select(Later.id).where(Later.pot_id == CareLog.pot_id, later, same).exists()


def refusal(garden: Garden, now: datetime) -> ColumnElement[str | None]:
    """Why `undo_answers` would refuse to take back a care log row now, or None, with its `AnswerUndo` outer-joined."""
    start = day_start(garden, now)
    other_day = select(Quest.id).where(Quest.id == CareLog.quest_id, Quest.day != garden_today(garden.timezone, now))
    live = select(Pot.id).where(Pot.id == CareLog.pot_id, Pot.removed_at.is_(None))
    return case(
        (AnswerUndo.log_id.is_(None), "That entry can't be undone."),
        (AnswerUndo.undone_at.is_not(None), ALREADY_UNDONE),
        (or_(AnswerUndo.answered_at < start, other_day.exists()), "Only today's answers can be undone."),
        (~live.exists(), "This pot has been removed."),
        (superseded(start), "A later entry for this pot replaced it, so it can no longer be undone."),
    )


def undoable(garden: Garden, now: datetime) -> ColumnElement[bool]:
    return refusal(garden, now).is_(None)


async def can_undo(session: AsyncSession, garden: Garden, log_id: int, now: datetime) -> bool:
    return await session.scalar(
        select(undoable(garden, now))
        .select_from(CareLog)
        .outerjoin(AnswerUndo, AnswerUndo.log_id == CareLog.id)
        .where(CareLog.id == log_id)
    )


async def next_wetting(
    session: AsyncSession, log: CareLog, undone: Sequence[int]
) -> Row[tuple[CareLog, datetime]] | None:
    """The first wetting answer saved after `log` that found its Water quest closed by it, and when it was answered:
    without `log`, that answer would have closed the quest, so the quest goes to it rather than opening again."""
    return (
        await session.execute(
            select(CareLog, AnswerUndo.answered_at)
            .join(AnswerUndo, AnswerUndo.log_id == CareLog.id)
            .where(CareLog.pot_id == log.pot_id, CareLog.id > log.id, CareLog.id.not_in(undone))
            .where(CareLog.quest_id.is_(None), CareLog.action.in_(WETTINGS))
            .order_by(CareLog.id)
            .limit(1)
        )
    ).first()


async def undo_answers(session: AsyncSession, garden: Garden, log_ids: Sequence[int], now: datetime) -> UndoOut:
    """Takes back answers given today, all of them or none: each care log row goes, its quest opens again, or goes to
    a later watering that would have answered it, and the pot or plant gets back what the answer replaced. The coins
    and experience stay, and the quest stays paid, so answering it again earns nothing. The pots are locked first, as
    every answer does, so an undo and an answer to the same pot run one after the other, and a second undo finds the
    first one's mark. Then the plants and the quests, in the global lock order, and no garden row: the coins are not
    touched. An answer's typed note stays, as a note of its own."""
    wanted = CareLog.garden_id == garden.id, CareLog.id.in_(log_ids)
    pot_ids = set(await session.scalars(select(CareLog.pot_id).where(*wanted, CareLog.pot_id.is_not(None))))
    await lock_pots(session, list(pot_ids))
    logs = {log.id: log for log in await session.scalars(select(CareLog).where(*wanted))}
    # A plant that was looked at gets its last look back below. It is locked here, before any quest, as the lock
    # order has it: the plant may have moved to a pot this request does not hold.
    looked = [log.plant_id for log in logs.values() if log.action in LOOKS]
    await session.execute(select(Plant.id).where(Plant.id.in_(looked)).order_by(Plant.id).with_for_update(key_share=True))
    undos = {
        undo.log_id: undo
        for undo in await session.scalars(
            select(AnswerUndo).where(AnswerUndo.garden_id == garden.id, AnswerUndo.log_id.in_(log_ids))
        )
    }
    today = garden_today(garden.timezone, now)
    refusals = select(CareLog.id, refusal(garden, now)).outerjoin(AnswerUndo, AnswerUndo.log_id == CareLog.id)
    refused = dict((await session.execute(refusals.where(*wanted))).all())
    answered = Quest.id.in_([log.quest_id for log in logs.values() if log.quest_id])
    await lock_quests(session, answered)
    quests = {
        quest.id: quest
        for quest in await session.scalars(select(Quest).where(answered).execution_options(populate_existing=True))
    }
    for log_id in log_ids:
        if log_id not in refused and log_id not in undos:
            raise HTTPException(404, "Entry not found.")
        if (reason := refused.get(log_id, ALREADY_UNDONE)) is not None:
            raise HTTPException(409, reason)
    reopened = []
    for log_id in log_ids:
        log, undo = logs[log_id], undos[log_id]
        if (quest := quests.get(log.quest_id)) is not None:
            if quest.kind is QuestKind.water and (heir := await next_wetting(session, log, log_ids)) is not None:
                heir.CareLog.quest_id, quest.answer, quest.completed_at = quest.id, heir.CareLog.action, heir.answered_at
            else:
                quest.status, quest.answer, quest.completed_at = QuestStatus.open, None, None
                reopened.append(quest.id)
        facts = {name: value for name in POT_FACTS if (value := getattr(undo, name)) is not None}
        if facts:
            await session.execute(update(Pot).where(Pot.id == log.pot_id).values(**facts))
        if log.action in LOOKS:
            await session.execute(
                update(Plant).where(Plant.id == log.plant_id).values(last_looked_on=undo.last_looked_on)
            )
        undo.undone_at = now
    noted = [log_id for log_id in log_ids if logs[log_id].note]
    await session.execute(update(CareLog).where(CareLog.id.in_(noted)).values(action=LogAction.noted, quest_id=None))
    await session.execute(delete(CareLog).where(CareLog.id.in_(log_ids), CareLog.id.not_in(noted)))
    if any(log.action is LogAction.picked for log in logs.values()):
        await refuse_overdrawn(session, garden)
    logger.info(
        "[undo] logs=%s pots=%s quests=%s reopened=%s day=%s notes_kept=%s",
        list(log_ids), sorted({log.pot_id for log in logs.values()}), sorted(quests), reopened, today, noted,
    )
    return UndoOut(log_ids=list(log_ids), message=UNDONE[min(len(reopened), 2)] + (NOTE_KEPT if noted else ""))


async def add_pot_photo(
    session: AsyncSession, garden: Garden, pot_id: int, photo_path: str, size: int, now: datetime,
    plant_id: int | None = None,
) -> PotPhotoOut:
    log_id = await add_log(
        session, garden, now, pot_id=pot_id, plant_id=plant_id, action=LogAction.photo, photo_path=photo_path
    )
    logger.info("[pot_photo] pot=%s plant=%s log=%s file=%s bytes=%s", pot_id, plant_id, log_id, photo_path, size)
    return PotPhotoOut(log_id=log_id, photo_url=photo_url(photo_path))


async def add_pot_note(session: AsyncSession, garden: Garden, pot: Pot, note: str, now: datetime) -> NotedOut:
    plant_id = pot.plants[0].id if len(pot.plants) == 1 else None
    log_id = await add_log(session, garden, now, pot_id=pot.id, plant_id=plant_id, action=LogAction.noted, note=note)
    logger.info("[note] pot=%s plant=%s log=%s chars=%s", pot.id, plant_id, log_id, len(note))
    return NotedOut(log_id=log_id)


# One feed a garden day: a second tap that day finds the first its plants own. A feed pays nothing and opens or closes no quest.
async def feed_pot(session: AsyncSession, garden: Garden, pot: Pot, on: date | None, now: datetime) -> FedOut:
    today = garden_today(garden.timezone, now)
    on = on or today
    at = care_at(garden, today, on, now, "feed")
    await lock_pots(session, [pot.id])
    planted = await planted_since(session, [pot.id])
    if planted is None:
        raise HTTPException(409, "This pot has no plant.")
    check_planted_by(garden, planted, on)
    feeds = owned_logs(garden, pot.plants, CareLog.action == LogAction.fed, on_day(garden, on)).subquery()
    log_id = await session.scalar(select(feeds.c.id).limit(1))
    if log_id is None:
        plant_id = pot.plants[0].id if len(pot.plants) == 1 else None
        log_id = await add_answer(session, garden, now, at, {}, pot_id=pot.id, plant_id=plant_id, action=LogAction.fed)
    logger.info("[feed] pot=%s on=%s log=%s", pot.id, on, log_id)
    return FedOut(
        log_id=log_id, can_undo=await can_undo(session, garden, log_id, now), message=FED.format(earlier(on, today))
    )


# A pick of fruit can say how many it took, unless it was the lot: that pick ended the plant in its own transaction.
def countable(category: Category, catalogue_key: str | None, removed_at: datetime | None, picked_at: datetime) -> bool:
    return harvest_of(category, catalogue_key) is Harvest.pick and removed_at != picked_at


async def pot_history(
    session: AsyncSession, garden: Garden, pot_id: int, limit: int, now: datetime
) -> list[HistoryEntry]:
    """`can_undo` marks the entries `undo_answers` would take back now."""
    rows = await session.execute(
        select(
            CareLog.id,
            CareLog.action,
            CareLog.note,
            CareLog.amount.label("count"),
            (literal(f"{MEDIA_URL}/") + CareLog.photo_path).label("photo_url"),
            Plant.name.label("plant_name"),
            CareLog.created_at,
            undoable(garden, now).label("can_undo"),
            CareProfile.category,
            CareProfile.catalogue_key,
            Plant.removed_at,
        )
        .outerjoin(Plant, Plant.id == CareLog.plant_id)
        .outerjoin(CareProfile, CareProfile.id == Plant.care_profile_id)
        .outerjoin(AnswerUndo, AnswerUndo.log_id == CareLog.id)
        .where(CareLog.pot_id == pot_id)
        .order_by(CareLog.created_at.desc(), CareLog.id.desc())
        .limit(limit)
    )
    return [
        HistoryEntry(
            **row._mapping,
            countable=row.action is LogAction.picked
            and countable(row.category, row.catalogue_key, row.removed_at, row.created_at),
        )
        for row in rows
    ]
