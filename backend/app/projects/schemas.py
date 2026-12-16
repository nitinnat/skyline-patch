from datetime import date

from pydantic import BaseModel

from app.quests.schemas import Paid
from app.season import Season


class StepOut(BaseModel):
    label: str
    have: int
    need: int


# `in_season` is false for a seasonal project between its seasons, and `claimed_on` is the day its latest run was
# claimed.
class ProjectOut(BaseModel):
    key: str
    name: str
    blurb: str
    season: Season | None
    purse: int
    steps: list[StepOut]
    complete: bool
    claimed: bool
    claimed_on: date | None
    in_season: bool


class ClaimOut(Paid):
    project: ProjectOut


class SeasonKept(BaseModel):
    season: Season
    kept_on: date | None


# The pavilion stands at `stage`, one for each season kept.
class GardenYearOut(BaseModel):
    stage: int
    seasons: list[SeasonKept]
