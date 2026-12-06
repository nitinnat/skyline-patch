import gzip
from functools import cache
from math import asin, cos, radians, sin, sqrt
from pathlib import Path

from pydantic import BaseModel

TOWNS = Path(__file__).parent / "towns.tsv.gz"
EARTH_MILES = 3958.8
NEAR_MILES = 60
# Where the seeded garden sits until the owner sets a location, so it is never named after a town.
PLACEHOLDER = (40.0, -100.0)


class Town(BaseModel):
    name: str
    region: str | None
    country: str | None
    latitude: float
    longitude: float

    @property
    def label(self) -> str:
        return ", ".join(part for part in (self.name, self.region or self.country) if part)


@cache
def bundled_towns() -> list[Town]:
    with gzip.open(TOWNS, "rt", encoding="utf-8") as lines:
        return [
            Town(name=name, region=region or None, country=country or None, latitude=lat, longitude=lon)
            for name, region, country, lat, lon in (line.rstrip("\n").split("\t") for line in lines)
        ]


def get_towns() -> list[Town]:
    return bundled_towns()


def miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    a = sin(radians(lat2 - lat1) / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(radians(lon2 - lon1) / 2) ** 2
    return 2 * EARTH_MILES * asin(sqrt(a))


def nearest_town(lat: float, lon: float, towns: list[Town]) -> Town | None:
    """The closest town within NEAR_MILES. Towns are compared on a flat projection around `lat`, which ranks them
    the same as great-circle distance at these ranges, and is much cheaper over the whole list."""
    squeeze = cos(radians(lat))
    town = min(
        towns,
        key=lambda t: (t.latitude - lat) ** 2 + (((t.longitude - lon + 180) % 360 - 180) * squeeze) ** 2,
        default=None,
    )
    return town if town and miles(lat, lon, town.latitude, town.longitude) <= NEAR_MILES else None
