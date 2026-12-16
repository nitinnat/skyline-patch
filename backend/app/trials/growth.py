from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, timedelta

from app.beds.rules import Start, emerged_on
from app.catalogue import Entry
from app.garden.climate import Typical
from app.garden.growth_model import DAY, expected_line, middle, outlook, pace
from app.models import Category, Stage
from app.weather.client import DayWeather


@dataclass(frozen=True)
class TrialGrowth:
    """`stage` is None until the trial is up. `grown_days` is how many full growing days its weather since it went in
    has come to out of `days`: a day below its cold limit grows nothing and a cool one a share. `flowers_on` and
    `harvest_on` are the days the growth model puts its milestones on, None where it has none."""

    stage: Stage | None
    up_on: date
    days: int
    grown_days: int
    expected: str | None
    flowers_on: date | None = None
    harvest_on: date | None = None


def trial_growth(
    entry: Entry, start: Start, today: date, recorded: Mapping[date, DayWeather], typical: Typical | None, south: bool
) -> TrialGrowth:
    """A trial grows as the growth model grows a real plant outdoors on the garden's own weather, from the day it is
    up, at the seedling stage, as no one confirms a trial's stage."""
    went_in = start.sown_on or start.planted_out_on
    up_on = emerged_on(start, entry.growth)
    days = (today - went_in).days
    grown = sum(pace(went_in + n * DAY, recorded, entry.min_temp_f, typical)[0] for n in range(days))
    if up_on > today:
        return TrialGrowth(None, up_on, days, round(grown), None)
    found = outlook(entry.growth, Stage.seedling, up_on, today, recorded, entry.min_temp_f, south, typical)
    stage = found.stage if found else Stage.seedling
    line = found and expected_line(found, stage, entry.category is Category.fruiting, today)
    flowers_on, harvest_on = (found.flowers_on, found.harvest_on) if found else (None, None)
    return TrialGrowth(stage, up_on, days, round(grown), line, flowers_on, harvest_on)


def finished_on(entry: Entry, start: Start) -> date | None:
    """The day a trial reaches the age its plant is typically harvested at, or else first flowers: the end of its trial.
    None for a plant with neither count."""
    days = middle(entry.growth.harvest_days) or middle(entry.growth.flower_days)
    return days and (start.sown_on or start.planted_out_on) + timedelta(days=round(days))
