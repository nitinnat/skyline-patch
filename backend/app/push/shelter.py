import asyncio
import json
import logging
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import httpx
from fastapi import FastAPI
from sqlalchemy import delete, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import garden_today
from app.config import settings
from app.models import Garden, PairedDevice
from app.pairing.access import DEVICE_LIFETIME, IDLE_LIFETIME
from app.push.models import PushSubscription, ShelterNotice
from app.push.send import Sent, send
from app.push.vapid import vapid_key
from app.quests.economy import FROST_F
from app.quests.rules import DAY, Limit, PotFacts, Weather, exceeded
from app.quests.sync import load_pot_facts
from app.weather.service import get_weather

logger = logging.getLogger(__name__)

WATCH_SECONDS = 15 * 60
# The garden's own clock: nothing is sent while the owner is likely asleep, and a need found then waits for morning.
SEND_FROM, SEND_UNTIL = time(8), time(21)
KEEP_NOTICES = timedelta(days=7)


@dataclass(frozen=True)
class Need:
    """Pots out in weather one of their plants cannot take. `night` is the forecast day it is read from, which is
    what makes a notice the same one when it is found again."""

    cause: Limit
    night: date
    title: str
    pots: int


def shelter_needs(pots: Sequence[PotFacts], weather: Weather, today: date) -> list[Need]:
    """Cold tonight and tomorrow night and wind today, nearest first, for the pots Shelter asks about: the ones
    `protect_reason` does not rule out, against the same limits. The days are named as Today's headline names
    them. When the rules read the forecast by the hour, a night stays one `night` here."""
    out = [pot for pot in pots if not pot.sheltered and not pot.indoor]

    def past(limit: Limit, day: date) -> int:
        return sum(any(limit in exceeded(plant, weather[day]) for plant in pot.plants) for pot in out)

    needs = []
    for night, when in ((today, "tonight"), (today + DAY, "tomorrow night")):
        if night in weather and (count := past(Limit.cold, night)):
            name = "Frost" if weather[night].temp_min_f <= FROST_F else "Cold"
            needs.append(Need(Limit.cold, night, f"{name} {when}", count))
    if today in weather and (count := past(Limit.wind, today)):
        needs.append(Need(Limit.wind, today, "Strong gusts today", count))
    return needs


def message(need: Need) -> bytes:
    """All that leaves the house: the cause, the night and a count. No place and no plant."""
    pots = "1 pot" if need.pots == 1 else f"{need.pots} pots"
    return json.dumps({"title": need.title, "body": f"{pots} may want shelter.", "tag": f"shelter-{need.cause.value}"}).encode()


async def live_subscriptions(session: AsyncSession, now: datetime) -> list[PushSubscription]:
    """A device that has lapsed is no longer let in, so its subscriptions go before anything is sent to them."""
    lapsed = select(PairedDevice.id).where(
        or_(PairedDevice.created_at <= now - DEVICE_LIFETIME, PairedDevice.last_seen <= now - IDLE_LIFETIME)
    )
    dropped = await session.execute(delete(PushSubscription).where(PushSubscription.device_id.in_(lapsed)))
    if dropped.rowcount:
        logger.info("[push] dropped %s subscriptions of lapsed devices", dropped.rowcount)
    return list(await session.scalars(select(PushSubscription).order_by(PushSubscription.id)))


async def claim(session: AsyncSession, garden: Garden, need: Need, now: datetime) -> bool:
    """True the first time this night and cause is claimed, whoever else is asking."""
    claimed = await session.execute(
        insert(ShelterNotice)
        .values(garden_id=garden.id, night=need.night, cause=need.cause.value, sent_at=now)
        .on_conflict_do_nothing()
        .returning(ShelterNotice.night)
    )
    return claimed.first() is not None


async def notify_shelter(session: AsyncSession, now: datetime, http: httpx.AsyncClient) -> None:
    """Tells each subscribed browser once about a night's cold or a day's wind, the first time the forecast shows
    pots out in it. With nobody subscribed it does nothing, so the forecast is fetched in the background only for
    someone who asked. Each night and cause is claimed and committed before it is sent: a send that fails is not
    made again, so a notice can be missed and never repeated."""
    garden = await session.scalar(select(Garden).order_by(Garden.id).limit(1))
    if garden is None:
        return
    subscriptions = await live_subscriptions(session, now)
    await session.commit()
    if not subscriptions or not SEND_FROM <= now.astimezone(ZoneInfo(garden.timezone)).time() < SEND_UNTIL:
        return
    today = garden_today(garden.timezone, now)
    weather = await get_weather(session, garden, now, http)
    await session.commit()
    needs = shelter_needs(await load_pot_facts(session, garden, today, weather, growth=False), weather, today)
    await session.execute(delete(ShelterNotice).where(ShelterNotice.night < today - KEEP_NOTICES))
    first: dict[str, Need] = {}
    for need in needs:
        if await claim(session, garden, need, now):
            first.setdefault(need.cause.value, need)
    await session.commit()
    logger.info("[notify_shelter] garden=%s day=%s needs=%s new=%s subscriptions=%s", garden.id, today, len(needs),
                sorted(first), len(subscriptions))
    key = vapid_key(settings.ca_dir)
    gone: set[int] = set()
    for need in first.values():
        for subscription in subscriptions:
            if subscription.id in gone:
                continue
            sent = await send(http, key, subscription, message(need), f"shelter-{need.cause.value}", now, settings.push_contact)
            if sent is Sent.gone:
                gone.add(subscription.id)
            logger.info("[notify_shelter] cause=%s subscription=%s %s", need.cause.value, subscription.id, sent.value)
    await session.execute(delete(PushSubscription).where(PushSubscription.id.in_(gone)))
    await session.commit()


async def keep_watch(app: FastAPI) -> None:
    """The game is closed on the nights this matters, so the server looks by itself."""
    while True:
        await asyncio.sleep(WATCH_SECONDS)
        try:
            async with app.state.sessions() as session:
                await notify_shelter(session, app.state.clock(), app.state.http)
        except Exception:
            logger.exception("[notify_shelter] watch failed")
