import asyncio
from dataclasses import dataclass
from datetime import date, datetime
from zoneinfo import available_timezones
from typing import Any

import httpx
from pydantic import BaseModel, Field, FiniteFloat, field_validator

from app.config import settings

GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
USABLE = ("name", "latitude", "longitude", "timezone")
FETCH_SECONDS = 5
HEADERS = {"User-Agent": "garden-game/0.1"}
CURRENT_FIELDS = "weather_code,temperature_2m,cloud_cover,precipitation,wind_speed_10m,wind_direction_10m,is_day"
# Rain is remembered this far back, so it must cover the longest watering interval, MAX_INTERVAL_DAYS.
PAST_DAYS = 30


class Place(BaseModel):
    name: str
    region: str | None = Field(default=None, validation_alias="admin1")
    country: str | None = None
    latitude: float
    longitude: float
    timezone: str


class SearchResults(BaseModel):
    results: list[dict[str, Any]] = []


@dataclass(frozen=True)
class DayWeather:
    day: date
    temp_min_f: float
    temp_max_f: float
    precip_in: float
    wind_gust_mph: float


class Daily(BaseModel):
    time: list[date]
    temperature_2m_min: list[FiniteFloat | None]
    temperature_2m_max: list[FiniteFloat | None]
    precipitation_sum: list[FiniteFloat | None]
    wind_gusts_10m_max: list[FiniteFloat | None]

    @field_validator("time")
    @classmethod
    def days_are_distinct(cls, time: list[date]) -> list[date]:
        if len(set(time)) != len(time):
            raise ValueError("a day is repeated")
        return time


class Forecast(BaseModel):
    daily: Daily


class Current(BaseModel):
    time: datetime
    weather_code: int
    temperature_2m: FiniteFloat
    cloud_cover: FiniteFloat
    precipitation: FiniteFloat
    wind_speed_10m: FiniteFloat
    wind_direction_10m: FiniteFloat
    is_day: bool


class CurrentAnswer(BaseModel):
    current: Current


class TimezoneAnswer(BaseModel):
    timezone: str

    @field_validator("timezone")
    @classmethod
    def known(cls, timezone: str) -> str:
        if timezone not in available_timezones():
            raise ValueError("unknown timezone")
        return timezone


async def search_places(q: str, http: httpx.AsyncClient) -> list[Place]:
    """Raises httpx.HTTPError when the request fails and ValueError when the answer is not a geocoding answer.
    Open-Meteo leaves empty fields out, so a result without one of the USABLE fields is skipped."""
    response = await http.get(GEOCODING_URL, params={"name": q, "count": 5})
    response.raise_for_status()
    results = SearchResults.model_validate_json(response.content).results
    return [Place.model_validate(result) for result in results if all(result.get(key) is not None for key in USABLE)]


async def get_forecast(params: dict, http: httpx.AsyncClient) -> bytes:
    async with asyncio.timeout(FETCH_SECONDS):
        response = await http.get(
            f"{settings.weather_base_url}/v1/forecast", params=params, headers=HEADERS, timeout=FETCH_SECONDS
        )
    response.raise_for_status()
    return response.content


async def fetch_daily(lat: float, lon: float, tz: str, http: httpx.AsyncClient) -> list[DayWeather]:
    """Raises httpx.HTTPError when the request fails, TimeoutError when it takes longer than FETCH_SECONDS in all
    (httpx only bounds each phase) and ValueError when the answer is not a daily forecast.
    Open-Meteo sends null for a value it does not have, and a day with one is left out."""
    params = {
        "latitude": lat,
        "longitude": lon,
        "timezone": tz,
        "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum,wind_gusts_10m_max",
        "past_days": PAST_DAYS,
        "forecast_days": 4,
        "temperature_unit": "fahrenheit",
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
    }
    daily = Forecast.model_validate_json(await get_forecast(params, http)).daily
    rows = zip(daily.time, daily.temperature_2m_min, daily.temperature_2m_max, daily.precipitation_sum,
               daily.wind_gusts_10m_max, strict=True)
    return [DayWeather(*row) for row in rows if None not in row]


async def fetch_current(lat: float, lon: float, tz: str, http: httpx.AsyncClient) -> Current:
    """Raises as `fetch_daily` does. A missing or null value makes the answer unusable."""
    params = {
        "latitude": lat,
        "longitude": lon,
        "timezone": tz,
        "current": CURRENT_FIELDS,
        "temperature_unit": "fahrenheit",
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
        "timeformat": "unixtime",
    }
    return CurrentAnswer.model_validate_json(await get_forecast(params, http)).current


async def fetch_timezone(lat: float, lon: float, http: httpx.AsyncClient) -> str:
    """The timezone Open-Meteo works out for a place. Raises as `fetch_daily` does."""
    params = {"latitude": lat, "longitude": lon, "timezone": "auto", "current": "is_day"}
    return TimezoneAnswer.model_validate_json(await get_forecast(params, http)).timezone
