from datetime import date, timedelta

import httpx

VALID = {"display_name": "Basil", "category": "leafy_herb", "water_interval_days": 2,
         "min_temp_f": 50, "max_temp_f": 95, "max_wind_mph": 25, "details": {"light": "full sun"}}

PLACE = {"id": 1, "name": "Plainview", "admin1": "Nebraska", "country": "United States", "country_code": "US",
         "latitude": 40.0, "longitude": -100.0, "elevation": 800.0, "timezone": "America/Chicago"}


FORECAST_OFFSETS = range(-2, 4)
FORECAST_FIELDS = {"temp_min_f": ("temperature_2m_min", 50.0), "temp_max_f": ("temperature_2m_max", 75.0),
                   "precip_in": ("precipitation_sum", 0.0), "wind_gust_mph": ("wind_gusts_10m_max", 5.0)}


def forecast_body(today: date, **overrides: dict[int, float | None]) -> dict:
    """An Open-Meteo forecast answer for two days before `today` through three days after, mild and dry.
    An override maps a DayWeather field to {days from today: value}, e.g. temp_min_f={0: 28.0, 1: None}."""
    daily = {"time": [(today + timedelta(days=offset)).isoformat() for offset in FORECAST_OFFSETS]}
    daily |= {name: [default] * len(FORECAST_OFFSETS) for name, default in FORECAST_FIELDS.values()}
    for field, by_offset in overrides.items():
        for offset, value in by_offset.items():
            daily[FORECAST_FIELDS[field][0]][FORECAST_OFFSETS.index(offset)] = value
    return {"daily": daily}


class FakeClient:
    def __init__(self, result=None, error=None):
        self.result = result
        self.error = error
        self.calls = 0

    async def complete(self, name: str) -> dict:
        self.calls += 1
        if self.error:
            raise self.error
        return self.result


def geocoding(request: httpx.Request) -> httpx.Response:
    if request.url.params["name"] == "nowhere":
        return httpx.Response(200, json={"generationtime_ms": 0.5})
    if request.url.params["name"] == "partial":
        bare = {key: PLACE[key] for key in ["name", "latitude", "longitude", "timezone"]}
        unusable = [{key: value for key, value in PLACE.items() if key != missing} for missing in bare]
        return httpx.Response(200, json={"results": [PLACE, *unusable, {**PLACE, "timezone": None}, bare]})
    return httpx.Response(200, json={"results": [PLACE], "generationtime_ms": 0.5})


HANDLERS = {"geocoding-api.open-meteo.com": geocoding}


def open_meteo(request: httpx.Request) -> httpx.Response:
    return HANDLERS[request.url.host](request)
