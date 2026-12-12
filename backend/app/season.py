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
    return f"{day.year - 1 if day.month < 3 else day.year}-{season_on(day, latitude)}"


def season_start(day: date) -> date:
    month = day.month - day.month % 3
    return date(day.year, month, 1) if month else date(day.year - 1, 12, 1)
