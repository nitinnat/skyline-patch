from datetime import date
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.farm.catalogue import WOODEN
from app.models import Garden, OwnedDecoration, WeatherDay
from app.quests.economy import WINDY_MPH
from app.weather.service import measured_here
from app.wood.models import GaleWood


async def lying(session: AsyncSession, garden: Garden, today: date) -> list[date]:
    """Each past day whose stored gust reached the gale threshold and whose sticks he has not gathered, oldest first."""
    gathered = select(GaleWood.fell_on).where(GaleWood.garden_id == garden.id)
    return list(
        await session.scalars(
            select(WeatherDay.day)
            .where(WeatherDay.garden_id == garden.id, WeatherDay.day < today, WeatherDay.wind_gust_mph >= WINDY_MPH)
            .where(measured_here(garden), WeatherDay.day.not_in(gathered))
            .order_by(WeatherDay.day)
        )
    )


async def bundles(session: AsyncSession, garden: Garden) -> int:
    """A bundle of sticks for every gale gathered, less those each piece made from them took."""
    gathered = await session.scalar(select(func.count()).where(GaleWood.garden_id == garden.id))
    made = await session.execute(
        select(OwnedDecoration.item_key, func.count())
        .where(OwnedDecoration.garden_id == garden.id, OwnedDecoration.item_key.in_([piece.key for piece in WOODEN]))
        .group_by(OwnedDecoration.item_key)
    )
    cost = {piece.key: piece.bundles for piece in WOODEN}
    return gathered - sum(cost[key] * count for key, count in made)


async def wood_view(session: AsyncSession, garden: Garden, today: date) -> dict[str, Any]:
    return {"lying": await lying(session, garden, today), "bundles": await bundles(session, garden), "gale_mph": WINDY_MPH}
