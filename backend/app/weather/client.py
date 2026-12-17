from dataclasses import dataclass
from datetime import date, datetime
from typing import Annotated, Any
from zoneinfo import available_timezones

import httpx
from pydantic import AfterValidator, BaseModel, Field, FiniteFloat, NaiveDatetime, field_validator

from app.config import settings
from app.outside import fetch

GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
USABLE = ("name", "latitude", "longitude", "timezone")
FETCH_SECONDS = 5
CURRENT_FIELDS = "weather_code,temperature_2m,cloud_cover,precipitation,wind_speed_10m,wind_direction_10m,is_day"
# Rain is remembered this far back, so it must cover the longest watering interval, MAX_INTERVAL_DAYS.
PAST_DAYS = 30
# Today and the six days after it, which is as far as the days ahead look.
FORECAST_DAYS = 7


def known_timezone(timezone: str) -> str:
    if timezone not in available_timezones():
        raise ValueError("unknown timezone")
    return timezone


KnownTimezone = Annotated[str, AfterValidator(known_timezone)]


class Place(BaseModel):
    name: Annotated[str, Field(max_length=200)]
    region: Annotated[str | None, Field(max_length=200)] = Field(default=None, validation_alias="admin1")
    country: Annotated[str | None, Field(max_length=200)] = None
    latitude: Annotated[float, Field(ge=-90, le=90)]
    longitude: Annotated[float, Field(ge=-180, le=180)]
    timezone: KnownTimezone


class SearchResults(BaseModel):
    results: list[dict[str, Any]] = []


@dataclass(frozen=True)
class DayWeather:
    day: date
    temp_min_f: float
    temp_max_f: float
    precip_in: float
    wind_gust_mph: float
    weather_code: int | None = None
    wind_dir_deg: float | None = None


@dataclass(frozen=True)
class HourWeather:
    at: datetime
    temp_f: float
    gust_mph: float


class Daily(BaseModel):
    time: list[date]
    temperature_2m_min: list[FiniteFloat | None]
    temperature_2m_max: list[FiniteFloat | None]
    precipitation_sum: list[FiniteFloat | None]
    wind_gusts_10m_max: list[FiniteFloat | None]
    weather_code: list[int | None]
    wind_direction_10m_dominant: list[Annotated[FiniteFloat, Field(ge=0, le=360)] | None]

    @field_validator("time")
    @classmethod
    def days_are_distinct(cls, time: list[date]) -> list[date]:
        if len(set(time)) != len(time):
            raise ValueError("a day is repeated")
        return time


class Hourly(BaseModel):
    time: list[NaiveDatetime]
    temperature_2m: list[FiniteFloat | None]
    wind_gusts_10m: list[FiniteFloat | None]


class Forecast(BaseModel):
    daily: Daily
    hourly: Hourly | None = None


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
    timezone: KnownTimezone


async def search_places(q: str, http: httpx.AsyncClient) -> list[Place]:
    """Raises as `fetch` does, and ValueError when the answer is not a geocoding answer. Open-Meteo leaves empty
    fields out, so a result without one of the USABLE fields is skipped."""
    answer = await fetch(http, GEOCODING_URL, FETCH_SECONDS, params={"name": q, "count": 5})
    results = SearchResults.model_validate_json(answer).results
    return [Place.model_validate(result) for result in results if all(result.get(key) is not None for key in USABLE)]


async def get_forecast(params: dict, http: httpx.AsyncClient) -> bytes:
    return await fetch(http, f"{settings.weather_base_url}/v1/forecast", FETCH_SECONDS, params=params)


async def fetch_forecast(
    lat: float, lon: float, tz: str, http: httpx.AsyncClient
) -> tuple[list[DayWeather], list[HourWeather]]:
    """Raises as `fetch` does, and ValueError when the answer is not a daily forecast.
    Open-Meteo sends null for a value it does not have, and a day with one is left out, unless only its sky or its
    wind direction is unknown; so is an hour with one. Hours are on the garden's wall clock, so an hour the clocks go
    back over is kept once."""
    params = {
        "latitude": lat,
        "longitude": lon,
        "timezone": tz,
        "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum,wind_gusts_10m_max,weather_code,"
                 "wind_direction_10m_dominant",
        "hourly": "temperature_2m,wind_gusts_10m",
        "past_days": PAST_DAYS,
        "forecast_days": FORECAST_DAYS,
        "temperature_unit": "fahrenheit",
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
    }
    forecast = Forecast.model_validate_json(await get_forecast(params, http))
    daily, hourly = forecast.daily, forecast.hourly
    rows = zip(daily.time, daily.temperature_2m_min, daily.temperature_2m_max, daily.precipitation_sum,
               daily.wind_gusts_10m_max, daily.weather_code, daily.wind_direction_10m_dominant, strict=True)
    hours = {} if hourly is None else {
        row[0]: HourWeather(*row)
        for row in zip(hourly.time, hourly.temperature_2m, hourly.wind_gusts_10m, strict=True)
        if None not in row
    }
    return [DayWeather(*row) for row in rows if None not in row[:5]], list(hours.values())


async def fetch_current(lat: float, lon: float, tz: str, http: httpx.AsyncClient) -> Current:
    """Raises as `fetch_forecast` does. A missing or null value makes the answer unusable."""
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
    """The timezone Open-Meteo works out for a place. Raises as `fetch_forecast` does."""
    params = {"latitude": lat, "longitude": lon, "timezone": "auto", "current": "is_day"}
    return TimezoneAnswer.model_validate_json(await get_forecast(params, http)).timezone
