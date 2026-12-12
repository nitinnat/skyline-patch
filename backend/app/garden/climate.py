import math
from collections import defaultdict
from collections.abc import Callable, Mapping
from datetime import date
from statistics import fmean

from app.weather.client import DayWeather

Typical = Callable[[date], float]

# A smooth fit to how the surface air temperature averaged around a line of latitude runs: warmest at the equator,
# falling toward the poles, with a yearly swing that widens away from the equator and bottoms out about a month
# after the winter solstice. It knows nothing of altitude, coasts or a wet season, so it is only ever used moved
# to match what the garden has recorded.
EQUATOR_MEAN_F = 84.0
POLEWARD_DROP_F = 75.6
POLAR_SWING_F = 27.9
COLDEST_NORTHERN_DAY = 20
SAME_WEEKS = 7
ENOUGH_DAYS = 7


def mean_f(day: DayWeather) -> float:
    return (day.temp_min_f + day.temp_max_f) / 2


def normal_f(latitude: float, day: date) -> float:
    """An estimate, not a record: the usual mean temperature for the day of the year at this latitude."""
    sine = math.sin(math.radians(latitude))
    turn = 2 * math.pi * (day.timetuple().tm_yday - COLDEST_NORTHERN_DAY) / 365.25
    return EQUATOR_MEAN_F - POLEWARD_DROP_F * sine**2 - POLAR_SWING_F * sine * math.cos(turn)


def of_year(day: date, shift: int = 0) -> int:
    return (day.timetuple().tm_yday + shift - 1) % 365


def typical_means(records: Mapping[date, DayWeather], latitude: float) -> Typical:
    """The mean temperature to expect on a day the garden has no weather for, from its `records`, which must hold
    at least one day. Where it has recorded the same weeks of a year, their mean; otherwise the normal for its
    latitude, moved by how far its recorded days have run above or below that normal."""
    recorded = defaultdict(list)
    for day, weather in records.items():
        recorded[of_year(day)].append(mean_f(weather))
    above_normal = fmean(mean_f(weather) - normal_f(latitude, day) for day, weather in records.items())

    def typical(day: date) -> float:
        same_weeks = [
            mean for shift in range(-SAME_WEEKS, SAME_WEEKS + 1) for mean in recorded.get(of_year(day, shift), ())
        ]
        return fmean(same_weeks) if len(same_weeks) >= ENOUGH_DAYS else normal_f(latitude, day) + above_normal

    return typical
