import asyncio
import json
import logging
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import httpx
from fastapi import FastAPI
from sqlalchemy import delete, or_, select, update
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
from app.quests.rules import DAY, Limit, PotFacts, Weather
from app.quests.sync import load_pot_facts
from app.weather.figures import Coming, Reading
from app.weather.service import coming_weather, get_weather

logger = logging.getLogger(__name__)

WATCH_SECONDS = 15 * 60
# Long enough for start-up to settle, short enough that a server restarted often still looks.
FIRST_LOOK_SECONDS = 60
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


def daily(weather: Weather, today: date) -> Coming:
    """The days' figures in the hours' shape, for when the hours do not reach the end of tomorrow night."""
    nights = tuple(
        Reading(weather[day].temp_min_f, when)
        for day, when in ((today, "tonight"), (today + DAY, "tomorrow night"))
        if day in weather
    )
    return Coming(nights, Reading(weather[today].wind_gust_mph, "today") if today in weather else None)


NIGHT = {"tonight": 0, "tomorrow night": 1}


def shelter_needs(pots: Sequence[PotFacts], weather: Weather, today: date, coming: Coming | None) -> list[Need]:
    """Cold tonight and tomorrow night and the gusts still ahead today, nearest first, for the pots Shelter asks
    about: the ones `protect_reason` does not rule out, against the limits and the hours `breach` reads. The nights
    are named as Today's headline names them, and a night keeps its `night` from one day to the next."""
    out = [pot for pot in pots if not pot.sheltered and not pot.indoor]
    coming = coming or daily(weather, today)
    needs = []
    for low in coming.nights:
        if count := sum(any(low.value < plant.min_temp_f for plant in pot.plants) for pot in out):
            name = "Frost" if low.value <= FROST_F else "Cold"
            needs.append(Need(Limit.cold, today + NIGHT[low.when] * DAY, f"{name} {low.when}", count))
    gust = coming.gust
    if gust and (count := sum(any(gust.value > plant.max_wind_mph for plant in pot.plants) for pot in out)):
        needs.append(Need(Limit.wind, today, f"Strong gusts {gust.when}", count))
    return needs


def message(need: Need) -> bytes:
    """All that leaves the house: the cause, the night and a count. No place and no plant. The night is in the tag
    so that a later night's note alerts instead of quietly taking the place of one still on the screen."""
    pots = "1 pot" if need.pots == 1 else f"{need.pots} pots"
    return json.dumps({
        "title": need.title, "body": f"{pots} may want shelter.", "tag": f"shelter-{need.cause.value}-{need.night}",
    }).encode()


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
    someone who asked. Only the nearest need of each cause is told, so tomorrow night is left to be told tomorrow
    if tonight was. It is claimed and committed before it is sent: a send that fails is not made again, so a notice
    can be missed and never repeated."""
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
    needs = shelter_needs(
        await load_pot_facts(session, garden, today, weather, growth=False), weather, today,
        await coming_weather(session, garden, now),
    )
    await session.execute(delete(ShelterNotice).where(ShelterNotice.night < today - KEEP_NOTICES))
    nearest: dict[Limit, Need] = {}
    for need in needs:
        nearest.setdefault(need.cause, need)
    new = [need for need in nearest.values() if await claim(session, garden, need, now)]
    await session.commit()
    logger.info("[notify_shelter] garden=%s day=%s needs=%s new=%s subscriptions=%s", garden.id, today, len(needs),
                [need.cause.value for need in new], len(subscriptions))
    key = vapid_key(settings.ca_dir)
    gone: set[int] = set()
    refused: dict[int, datetime | None] = {}
    for need in new:
        for subscription in subscriptions:
            if subscription.id in gone:
                continue
            sent = await send(http, key, subscription, message(need), f"shelter-{need.cause.value}", now, settings.push_contact)
            if sent is Sent.gone:
                gone.add(subscription.id)
            elif sent is not Sent.failed:
                refused[subscription.id] = now if sent is Sent.refused else None
            logger.info("[notify_shelter] cause=%s subscription=%s %s", need.cause.value, subscription.id, sent.value)
    await session.execute(delete(PushSubscription).where(PushSubscription.id.in_(gone)))
    for subscription_id, at in refused.items():
        await session.execute(
            update(PushSubscription).where(PushSubscription.id == subscription_id).values(refused_at=at)
        )
    await session.commit()


async def keep_watch(app: FastAPI) -> None:
    """The game is closed on the nights this matters, so the server looks by itself, first soon after it starts.
    It does not look while the database and the code disagree."""
    if app.state.schema_refusal:
        return
    wait = FIRST_LOOK_SECONDS
    while True:
        await asyncio.sleep(wait)
        wait = WATCH_SECONDS
        try:
            async with app.state.sessions() as session:
                await notify_shelter(session, app.state.clock(), app.state.http)
        except Exception:
            logger.exception("[notify_shelter] watch failed")
