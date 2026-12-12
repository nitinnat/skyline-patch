import math
from collections import defaultdict
from collections.abc import Callable, Mapping
from datetime import date
from functools import cache
from statistics import fmean
from typing import NamedTuple

from app.weather.client import DayWeather


class Usual(NamedTuple):
    """The mean temperature to expect on a day, and whether the garden's own records of those weeks gave it."""

    mean_f: float
    recorded: bool


Typical = Callable[[date], Usual]

# Round numbers that sketch how temperature runs with latitude, not measurements of anywhere: about 85F through
# the year at the equator, 75F colder at the poles, and a yearly swing that grows to 28F either side of the mean
# at the poles and bottoms out about a month after the winter solstice.
EQUATOR_MEAN_F = 85
POLEWARD_DROP_F = 75
POLAR_SWING_F = 28
COLDEST_NORTHERN_DAY = 20
SAME_WEEKS = 7
ENOUGH_DAYS = 7
# How far a recorded day's warmth or cold against the normal is carried: in full on the day, not at all a season on.
FADE_DAYS = 91


def mean_f(day: DayWeather) -> float:
    return (day.temp_min_f + day.temp_max_f) / 2


def normal_f(latitude: float, day: date) -> float:
    """A guess, not a record: the usual mean temperature for the day of the year at this latitude. One latitude
    holds coasts, mountains and deserts, so a real place can sit 20F from it in either direction, and by a
    different amount in summer than in winter."""
    sine = math.sin(math.radians(latitude))
    turn = 2 * math.pi * (day.timetuple().tm_yday - COLDEST_NORTHERN_DAY) / 365.25
    return EQUATOR_MEAN_F - POLEWARD_DROP_F * sine**2 - POLAR_SWING_F * sine * math.cos(turn)


def of_year(day: date, shift: int = 0) -> int:
    return (day.timetuple().tm_yday + shift - 1) % 365


def typical_means(records: Mapping[date, DayWeather], latitude: float) -> Typical:
    """What to expect on a day the garden has no weather for. Where its `records` hold the same weeks of a year,
    their mean. Otherwise the normal for its latitude, moved by how its recorded days near that time of year ran
    against the normal. That move sets the level right close to the records and says nothing about the far side
    of the year, where a place's swing differs from the normal's, so it fades to nothing over FADE_DAYS."""
    recorded, against_normal = defaultdict(list), defaultdict(list)
    for day, weather in records.items():
        recorded[of_year(day)].append(mean_f(weather))
        against_normal[of_year(day)].append(mean_f(weather) - normal_f(latitude, day))

    @cache
    def moved(slot: int) -> float:
        near = [
            (1 - abs(shift) / FADE_DAYS, gap)
            for shift in range(1 - FADE_DAYS, FADE_DAYS)
            for gap in against_normal.get((slot + shift) % 365, ())
        ]
        if not near:
            return 0.0
        return max(weight for weight, _ in near) * fmean(
            [gap for _, gap in near], weights=[weight for weight, _ in near]
        )

    def typical(day: date) -> Usual:
        same_weeks = [
            mean for shift in range(-SAME_WEEKS, SAME_WEEKS + 1) for mean in recorded.get(of_year(day, shift), ())
        ]
        if len(same_weeks) >= ENOUGH_DAYS:
            return Usual(fmean(same_weeks), True)
        return Usual(normal_f(latitude, day) + moved(of_year(day)), False)

    return typical
