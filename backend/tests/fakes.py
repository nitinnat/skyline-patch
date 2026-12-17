import json
from collections.abc import Sequence
from datetime import date, timedelta
from pathlib import Path

import httpx

from app.catalogue.schemas import Entry
from app.catalogue.service import ENTRIES, unique
from app.clock import garden_today
from app.deps import get_now
from app.main import app
from app.towns.lookup import Town
from app.weather.client import FORECAST_DAYS, PAST_DAYS, HourWeather

# How a leafy herb profile with no catalogue link is drawn: the category default.
HERB_LOOK = {
    "catalogue_key": None,
    "model": None,
    "form": "bushy_herb",
    "look": {"leaf": "oval", "leaf_color": "#5a9a40", "leaf_size": 1.0, "height_in": 12.0, "spread_in": 12.0,
             "density": 0.7, "flower_shape": "none", "flower_color": None, "fruit_shape": "none", "fruit_color": None,
             "fruit_unripe_color": None, "fruit_size": None, "fruit_length_in": None},
    "light": None,
    "notes": None,
    "estimated": False,
}

TOWNS = [
    Town(name="Bramblecombe", region="Hollowmere", country="Fernland", latitude=12.5, longitude=45.25),
    Town(name="Thistlewick", region="Hollowmere", country="Fernland", latitude=12.9, longitude=45.6),
    Town(name="Wrenford", region=None, country="Isle of Quill", latitude=-8.0, longitude=179.9),
]

PLACE = {"id": 1, "name": "Plainview", "admin1": "Nebraska", "country": "United States", "country_code": "US",
         "latitude": 40.0, "longitude": -100.0, "elevation": 800.0, "timezone": "America/Chicago"}


FORECAST_FIELDS = {"temp_min_f": ("temperature_2m_min", 50.0), "temp_max_f": ("temperature_2m_max", 75.0),
                   "precip_in": ("precipitation_sum", 0.0), "wind_gust_mph": ("wind_gusts_10m_max", 5.0),
                   "weather_code": ("weather_code", 1), "wind_dir_deg": ("wind_direction_10m_dominant", None)}


def forecast_body(
    today: date, past_days: int = PAST_DAYS, hours: Sequence[HourWeather] = (), **overrides: dict[int, float | None]
) -> dict:
    """An Open-Meteo forecast answer for `past_days` before `today` through six days after, mild, dry and clear,
    with an hourly block when `hours` are given. An override maps a DayWeather field to {days from today: value},
    e.g. temp_min_f={0: 28.0, 1: None}."""
    offsets = range(-past_days, FORECAST_DAYS)
    daily = {"time": [(today + timedelta(days=offset)).isoformat() for offset in offsets]}
    daily |= {name: [default] * len(offsets) for name, default in FORECAST_FIELDS.values()}
    for field, by_offset in overrides.items():
        for offset, value in by_offset.items():
            daily[FORECAST_FIELDS[field][0]][offsets.index(offset)] = value
    if not hours:
        return {"daily": daily}
    hourly = {
        "time": [hour.at.isoformat(timespec="minutes") for hour in hours],
        "temperature_2m": [hour.temp_f for hour in hours],
        "wind_gusts_10m": [hour.gust_mph for hour in hours],
    }
    return {"daily": daily, "hourly": hourly}


OWNERS_PLANTS = ("sweet-cherry", "lemon", "banana-pepper", "chilli", "capsicum", "okra", "brinjal", "baby-brinjal")


def validate_entries(raw: list[dict]) -> list[Entry]:
    return unique(ENTRIES.validate_python(raw))


def geocoding(request: httpx.Request) -> httpx.Response:
    if request.url.params["name"] == "nowhere":
        return httpx.Response(200, json={"generationtime_ms": 0.5})
    if request.url.params["name"] == "partial":
        bare = {key: PLACE[key] for key in ["name", "latitude", "longitude", "timezone"]}
        unusable = [{key: value for key, value in PLACE.items() if key != missing} for missing in bare]
        return httpx.Response(200, json={"results": [PLACE, *unusable, {**PLACE, "timezone": None}, bare]})
    return httpx.Response(200, json={"results": [PLACE], "generationtime_ms": 0.5})


def forecast(hours: Sequence[HourWeather] = (), **overrides: dict[int, float | None]):
    """A handler answering the days asked for around the garden date of the current `set_now` value."""

    def handler(request: httpx.Request) -> httpx.Response:
        params = request.url.params
        today = garden_today(params["timezone"], app.dependency_overrides[get_now]())
        return httpx.Response(200, json=forecast_body(today, int(params["past_days"]), hours, **overrides))

    return handler


def refuse(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectError("refused")


FIXTURES = Path(__file__).parent / "fixtures"
# One real answer each, for "basil" and for Ocimum basilicum, trimmed of photos and other unused fields.
INATURALIST_ANSWER = json.loads((FIXTURES / "inaturalist_basil.json").read_text())
WIKIPEDIA_ANSWER = json.loads((FIXTURES / "wikipedia_basil.json").read_text())


def inaturalist(request: httpx.Request) -> httpx.Response:
    return httpx.Response(200, json=INATURALIST_ANSWER)


def wikipedia(request: httpx.Request) -> httpx.Response:
    return httpx.Response(200, json=WIKIPEDIA_ANSWER)


WEATHER_HOST = "api.open-meteo.com"
INATURALIST_HOST = "api.inaturalist.org"
WIKIPEDIA_HOST = "en.wikipedia.org"
HANDLERS = {
    "geocoding-api.open-meteo.com": geocoding,
    WEATHER_HOST: forecast(),
    INATURALIST_HOST: inaturalist,
    WIKIPEDIA_HOST: wikipedia,
}


def open_meteo(request: httpx.Request) -> httpx.Response:
    return HANDLERS[request.url.host](request)
