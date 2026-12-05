import logging
from collections.abc import Sequence
from datetime import datetime, timedelta

from fastapi import HTTPException, UploadFile
from sqlalchemy import RowMapping, literal, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import CareLog, Garden, LogAction, Plant, Pot, Quest, QuestKind, QuestStatus
from app.quests.economy import EARLY_WATER_NUDGE, MAX_FACTOR, MIN_FACTOR, SOIL_WET_NUDGE
from app.quests.photos import MEDIA_URL, save_photo
from app.quests.rules import DAY, rest_reason
from app.quests.schemas import ActionOut, CompleteIn, PotPhotoOut, WaterIn
from app.quests.sync import WETTINGS, Synced

logger = logging.getLogger(__name__)

DUPLICATE_WINDOW = timedelta(seconds=10)
PAID = "Nice work. +{} coins."
PAID_FOR_ANSWER = {
    "soil_wet": "Good check. +{} coins. I'll wait longer next time.",
    "something_off": "Thanks for looking. +{} coins. Add a photo so you remember what you saw.",
}
NOTE_SAVED = "Thanks for looking. +{} coins. Your note is saved."
LOGGED = "Logged."
MOIST = "Logged. The soil was probably still moist, so no coins this time."
UNASKED = "Logged. No quest asked for this, so no coins this time."
ANSWERS = {
    QuestKind.protect: {"done": LogAction.sheltered},
    QuestKind.bring_out: {"done": LogAction.unsheltered},
    QuestKind.look_in: {"looks_good": LogAction.looked_ok, "something_off": LogAction.looked_off},
}


async def close_and_pay(session: AsyncSession, garden: Garden, quest: Quest, answer: str, now: datetime) -> int:
    """The only place coins are added. The caller holds the row lock on an open quest, so it is paid once, and the
    balance returned is the one the database computed."""
    quest.status = QuestStatus.done
    quest.answer = answer
    quest.completed_at = now
    return await session.scalar(
        update(Garden)
        .where(Garden.id == garden.id)
        .values(coins=Garden.coins + quest.reward_coins)
        .returning(Garden.coins)
        .execution_options(synchronize_session=False)
    )


async def add_log(session: AsyncSession, garden: Garden, now: datetime, **fields) -> int:
    log = CareLog(garden_id=garden.id, created_at=now, **fields)
    session.add(log)
    await session.flush()
    return log.id


async def water_pot(
    session: AsyncSession, garden: Garden, synced: Synced, pot_id: int, body: WaterIn, now: datetime
) -> ActionOut:
    facts = next((pot for pot in synced.pots if pot.id == pot_id), None)
    if facts is None:
        raise HTTPException(404, "Pot not found.")
    if not facts.plants:
        raise HTTPException(409, "This pot has no plant.")
    # Taps on one pot queue on its row, so the second of two at once finds the first one's log below. The lock is
    # FOR NO KEY UPDATE: a plain FOR UPDATE would block another action's care log insert, which key-share locks the
    # pot it references, and deadlock with it once both reach the garden's coins.
    factor = await session.scalar(
        select(Pot.interval_factor).where(Pot.id == pot_id).with_for_update(key_share=True)
    )
    duplicate = await session.scalar(
        select(CareLog.id)
        .where(CareLog.pot_id == pot_id, CareLog.action.in_(WETTINGS), CareLog.created_at >= now - DUPLICATE_WINDOW)
        .order_by(CareLog.created_at.desc(), CareLog.id.desc())
        .limit(1)
    )
    balance = select(Garden.coins).where(Garden.id == garden.id)
    if duplicate is not None:
        logger.info("[water] pot=%s answer=%s duplicate_of=%s", pot_id, body.answer, duplicate)
        return ActionOut(log_id=duplicate, coins_earned=0, coins=await session.scalar(balance), message=LOGGED)
    quest = await session.scalar(
        select(Quest)
        .where(Quest.garden_id == garden.id, Quest.pot_id == pot_id, Quest.day == synced.today)
        .where(Quest.kind == QuestKind.water, Quest.status == QuestStatus.open)
        .with_for_update()
    )
    nudged, earned, message = factor, 0, LOGGED
    if quest is not None:
        coins = await close_and_pay(session, garden, quest, body.answer, now)
        earned = quest.reward_coins
        message = PAID_FOR_ANSWER.get(body.answer, PAID).format(earned)
        if body.answer == "soil_wet":
            nudged = min(MAX_FACTOR, factor * SOIL_WET_NUDGE)
    else:
        coins = await session.scalar(balance)
        if body.answer == "watered" and rest_reason(facts, synced.weather, synced.today) is not None:
            message = MOIST
        elif body.answer == "watered":
            message = UNASKED
            if facts.last_watered_on not in (synced.today, synced.today - DAY):
                nudged = max(MIN_FACTOR, factor * EARLY_WATER_NUDGE)
    if nudged != factor:
        await session.execute(update(Pot).where(Pot.id == pot_id).values(interval_factor=nudged))
    log_id = await add_log(
        session, garden, now, pot_id=pot_id, quest_id=quest and quest.id, action=LogAction(body.answer), note=body.note
    )
    logger.info(
        "[water] pot=%s answer=%s quest=%s coins=%s factor=%.2f",
        pot_id, body.answer, quest and quest.id, earned, nudged,
    )
    return ActionOut(log_id=log_id, coins_earned=earned, coins=coins, message=message)


async def complete_quest(
    session: AsyncSession, garden: Garden, synced: Synced, quest_id: int, body: CompleteIn, now: datetime
) -> ActionOut:
    quest = await session.scalar(
        select(Quest).where(Quest.id == quest_id, Quest.garden_id == garden.id).with_for_update()
    )
    if quest is None:
        raise HTTPException(404, "Quest not found.")
    if quest.status is not QuestStatus.open:
        raise HTTPException(409, "This quest is already closed.")
    if quest.kind is QuestKind.water:
        raise HTTPException(409, "Answer water quests from the pot.")
    action = ANSWERS[quest.kind].get(body.answer)
    if action is None:
        raise HTTPException(422, "That answer does not fit this quest.")
    plant_id = None
    if quest.kind is QuestKind.look_in:
        plant_id = quest.plant_id
        await session.execute(update(Plant).where(Plant.id == plant_id).values(last_looked_on=synced.today))
    else:
        await session.execute(
            update(Pot).where(Pot.id == quest.pot_id).values(sheltered=action is LogAction.sheltered)
        )
    coins = await close_and_pay(session, garden, quest, body.answer, now)
    log_id = await add_log(
        session, garden, now, pot_id=quest.pot_id, plant_id=plant_id, quest_id=quest.id, action=action, note=body.note
    )
    logger.info(
        "[complete] quest=%s kind=%s answer=%s pot=%s plant=%s coins=%s",
        quest.id, quest.kind, body.answer, quest.pot_id, quest.plant_id, quest.reward_coins,
    )
    message = NOTE_SAVED if body.answer == "something_off" and body.note else PAID_FOR_ANSWER.get(body.answer, PAID)
    return ActionOut(
        log_id=log_id, coins_earned=quest.reward_coins, coins=coins, message=message.format(quest.reward_coins)
    )


async def attach_photo(session: AsyncSession, garden: Garden, log_id: int, file: UploadFile) -> str:
    # Two uploads to one entry queue on its row, so the second finds the first one's photo and stores nothing.
    log = await session.scalar(
        select(CareLog).where(CareLog.id == log_id, CareLog.garden_id == garden.id).with_for_update()
    )
    if log is None:
        raise HTTPException(404, "Care log entry not found.")
    if log.photo_path is not None:
        raise HTTPException(409, "This entry already has a photo.")
    log.photo_path = await save_photo(file)
    logger.info("[photo] log=%s file=%s bytes=%s", log.id, log.photo_path, file.size)
    return f"{MEDIA_URL}/{log.photo_path}"


async def add_pot_photo(
    session: AsyncSession, garden: Garden, pot: Pot, file: UploadFile, now: datetime
) -> PotPhotoOut:
    photo_path = await save_photo(file)
    log_id = await add_log(session, garden, now, pot_id=pot.id, action=LogAction.photo, photo_path=photo_path)
    logger.info("[pot_photo] pot=%s log=%s file=%s bytes=%s", pot.id, log_id, photo_path, file.size)
    return PotPhotoOut(log_id=log_id, photo_url=f"{MEDIA_URL}/{photo_path}")


async def pot_history(session: AsyncSession, pot_id: int, limit: int) -> Sequence[RowMapping]:
    rows = await session.execute(
        select(
            CareLog.id,
            CareLog.action,
            CareLog.note,
            (literal(f"{MEDIA_URL}/") + CareLog.photo_path).label("photo_url"),
            Plant.name.label("plant_name"),
            CareLog.created_at,
        )
        .outerjoin(Plant, Plant.id == CareLog.plant_id)
        .where(CareLog.pot_id == pot_id)
        .order_by(CareLog.created_at.desc(), CareLog.id.desc())
        .limit(limit)
    )
    return rows.mappings().all()
