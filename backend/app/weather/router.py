import logging
from datetime import datetime
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from app.deps import current_garden, get_http, get_now
from app.models import Garden
from app.outside import OPEN_METEO, Lookups
from app.weather.client import fetch_timezone
from app.weather.conditions import Condition, condition_for
from app.weather.service import current_weather

logger = logging.getLogger(__name__)
router = APIRouter()
TIMEZONES = Lookups[str](OPEN_METEO)


class WeatherNow(BaseModel):
    condition: Condition
    temperature_f: float | None = None
    cloud_cover: float | None = None
    precipitation_in: float | None = None
    wind_mph: float | None = None
    wind_direction_deg: float | None = None
    is_day: bool | None = None
    observed_at: datetime | None = None


class TimezoneOut(BaseModel):
    timezone: str


@router.get("/weather/now", response_model=WeatherNow)
async def weather_now(
    garden: Garden = Depends(current_garden),
    now: datetime = Depends(get_now),
    http: httpx.AsyncClient = Depends(get_http),
) -> WeatherNow:
    current = await current_weather(garden, now, http)
    if current is None:
        return WeatherNow(condition=Condition.unknown)
    return WeatherNow(
        condition=condition_for(current.weather_code),
        temperature_f=current.temperature_2m,
        cloud_cover=current.cloud_cover,
        precipitation_in=current.precipitation,
        wind_mph=current.wind_speed_10m,
        wind_direction_deg=current.wind_direction_10m,
        is_day=current.is_day,
        observed_at=current.time,
    )


@router.get("/timezone", response_model=TimezoneOut)
async def timezone_at(
    lat: Annotated[float, Query(ge=-90, le=90)],
    lon: Annotated[float, Query(ge=-180, le=180)],
    now: datetime = Depends(get_now),
    http: httpx.AsyncClient = Depends(get_http),
) -> TimezoneOut:
    place = round(lat, 2), round(lon, 2)
    try:
        return TimezoneOut(timezone=await TIMEZONES.answer(place, now, lambda: fetch_timezone(*place, http)))
    except (httpx.HTTPError, ValueError, TimeoutError) as exc:
        logger.warning("[timezone] lookup failed with %s", type(exc).__name__)
        raise HTTPException(502, "Timezone lookup is unavailable.") from None
