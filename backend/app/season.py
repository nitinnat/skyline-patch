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
