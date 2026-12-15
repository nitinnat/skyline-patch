from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, time, timedelta

from app.weather.client import HourWeather

DUSK, DAWN = time(18), time(9)
NOON = time(12)


@dataclass(frozen=True)
class Reading:
    value: float
    when: str


@dataclass(frozen=True)
class Coming:
    """The lowest hour of tonight and of tomorrow night, and the strongest gust still ahead today."""
    nights: tuple[Reading, ...]
    gust: Reading | None


def at_night(at: datetime) -> bool:
    return at.time() >= DUSK or at.time() < DAWN


def part_of_day(at: datetime) -> str:
    if at.time() < NOON:
        return "this morning"
    return "this afternoon" if at.time() < DUSK else "this evening"


def coming(hours: Sequence[HourWeather], now: datetime) -> Coming | None:
    """`hours` and `now` are on the garden's wall clock. Tonight is what is left of the night under way before
    9 am and the night that starts at 6 pm; tomorrow night runs from 6 pm tomorrow to 9 am the day after. None when
    the hours stop before tomorrow night ends, so the daily figures stand in."""
    turn = datetime.combine(now.date() + timedelta(days=1), DAWN)
    end = turn + timedelta(days=1)
    if max((hour.at for hour in hours), default=datetime.min) < end - timedelta(hours=1):
        return None
    ahead = [hour for hour in hours if hour.at >= now.replace(minute=0, second=0, microsecond=0)]
    nights = []
    for when, start, until in (("tonight", datetime.min, turn), ("tomorrow night", turn, end)):
        if lows := [hour.temp_f for hour in ahead if start <= hour.at < until and at_night(hour.at)]:
            nights.append(Reading(min(lows), when))
    peak = max((hour for hour in ahead if hour.at.date() == now.date()), key=lambda hour: hour.gust_mph, default=None)
    return Coming(tuple(nights), None if peak is None else Reading(peak.gust_mph, part_of_day(peak.at)))
