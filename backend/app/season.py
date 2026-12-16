from bisect import bisect_right
from datetime import date
from enum import StrEnum


class Season(StrEnum):
    spring = "spring"
    summer = "summer"
    autumn = "autumn"
    winter = "winter"


# Meteorological seasons, as in the front end's `world/season.ts`: spring from 1 March in the north, 1 September in
# the south.
def season_on(day: date, latitude: float) -> Season:
    seasons = list(Season)
    return seasons[((day.month - 3) % 12 // 3 + (2 if latitude < 0 else 0)) % 4]


# As the front end's `seasonKey`: December's winter (summer in the south) runs into the next year and still counts as
# one season.
def season_key(day: date, latitude: float) -> str:
    return f"{season_year(day)}-{season_on(day, latitude)}"


def season_year(day: date) -> int:
    return day.year - 1 if day.month < 3 else day.year


BLEND_DAYS = 7


def u32(value: int) -> int:
    return value & 0xFFFFFFFF


def first_roll(text: str) -> float:
    """The farm's `rng(hash(text))()`: FNV-1a seeding mulberry32, in the browser's 32-bit integer arithmetic."""
    seed = 2166136261
    for char in text:
        seed = u32((seed ^ ord(char)) * 16777619)
    s = u32(seed + 0x6D2B79F5)
    t = u32((s ^ (s >> 15)) * (1 | s))
    t = u32(t + u32((t ^ (t >> 7)) * (61 | t))) ^ t
    return (t ^ (t >> 14)) / 4294967296


def smooth(t: float) -> float:
    return t * t * (3 - 2 * t)


# The season the farm draws a plant in, as `world/plants/seasonal.ts` picks it: in the week either side of a
# boundary the seasons blend, and each plant takes one side of it, seeded by its id.
def plant_season(day: date, latitude: float, plant_id: int) -> Season:
    seasons = list(Season)
    today = day.toordinal() + 0.5
    boundaries = [date(year, month, 1).toordinal() for year in (day.year - 1, day.year) for month in (3, 6, 9, 12)]
    boundaries.append(date(day.year + 1, 3, 1).toordinal())
    at = bisect_right(boundaries, today) - 1
    start, end = boundaries[at], boundaries[at + 1]
    index = (at + (2 if latitude < 0 else 0)) % 4
    to_next = 0.5 * smooth(max(0, 1 - (end - today) / BLEND_DAYS))
    from_last = 0.5 * smooth(max(0, 1 - (today - start) / BLEND_DAYS))
    mix = dict.fromkeys(seasons, 0.0)
    mix[seasons[index]] = 1
    mix[seasons[(index + 1) % 4]] += to_next
    mix[seasons[(index + 3) % 4]] += from_last
    mix[seasons[index]] -= to_next + from_last
    roll = first_roll(f"plant:{plant_id}")
    total = 0.0
    for season in seasons:
        total += mix[season]
        if roll < total:
            return season
    return seasons[index]


def season_start(day: date) -> date:
    month = day.month - day.month % 3
    return date(day.year, month, 1) if month else date(day.year - 1, 12, 1)
