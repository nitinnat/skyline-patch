import httpx
from pydantic import BaseModel, Field

GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"


class Place(BaseModel):
    name: str
    region: str | None = Field(default=None, validation_alias="admin1")
    country: str | None = None
    latitude: float
    longitude: float
    timezone: str


async def search_places(q: str, http: httpx.AsyncClient) -> list[Place]:
    response = await http.get(GEOCODING_URL, params={"name": q, "count": 5})
    response.raise_for_status()
    return [Place.model_validate(result) for result in response.json().get("results", [])]
