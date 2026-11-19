from typing import Any

import httpx
from pydantic import BaseModel, Field

GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
USABLE = ("name", "latitude", "longitude", "timezone")


class Place(BaseModel):
    name: str
    region: str | None = Field(default=None, validation_alias="admin1")
    country: str | None = None
    latitude: float
    longitude: float
    timezone: str


class SearchResults(BaseModel):
    results: list[dict[str, Any]] = []


async def search_places(q: str, http: httpx.AsyncClient) -> list[Place]:
    """Raises httpx.HTTPError when the request fails and ValueError when the answer is not a geocoding answer.
    Open-Meteo leaves empty fields out, so a result without one of the USABLE fields is skipped."""
    response = await http.get(GEOCODING_URL, params={"name": q, "count": 5})
    response.raise_for_status()
    results = SearchResults.model_validate_json(response.content).results
    return [Place.model_validate(result) for result in results if all(result.get(key) is not None for key in USABLE)]
