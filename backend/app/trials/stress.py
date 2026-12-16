from dataclasses import dataclass
from datetime import date

from app.models import Limit
from app.quests.rules import Limits, Weather, exceeded
from app.weather.client import DayWeather


@dataclass(frozen=True)
class Stress:
    """A day the weather went past one of a trial's limits: `figure` is the day's low, high or strongest gust, and
    `bound` the limit it went past."""

    on: date
    limit: Limit
    figure: float
    bound: int


def figure(limit: Limit, day: DayWeather) -> float:
    return {Limit.cold: day.temp_min_f, Limit.heat: day.temp_max_f, Limit.wind: day.wind_gust_mph}[limit]


def stresses(plant: Limits, went_in: date, today: date, recorded: Weather) -> list[Stress]:
    """Each stored day since the trial went in that went past its catalogue limits, weighed as a pot's quests weigh
    them, oldest first."""
    bounds = {Limit.cold: plant.min_temp_f, Limit.heat: plant.max_temp_f, Limit.wind: plant.max_wind_mph}
    return [
        Stress(on, limit, figure(limit, day), bounds[limit])
        for on, day in sorted(recorded.items())
        if went_in <= on <= today
        for limit in exceeded(plant, day)
    ]
