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
    no hour from now on is known, so the daily figures stand in."""
    ahead = [hour for hour in hours if hour.at >= now.replace(minute=0, second=0, microsecond=0)]
    if not ahead:
        return None
    turn = datetime.combine(now.date() + timedelta(days=1), DAWN)
    nights = []
    for when, start, end in (("tonight", datetime.min, turn), ("tomorrow night", turn, turn + timedelta(days=1))):
        if lows := [hour.temp_f for hour in ahead if start <= hour.at < end and at_night(hour.at)]:
            nights.append(Reading(min(lows), when))
    peak = max((hour for hour in ahead if hour.at.date() == now.date()), key=lambda hour: hour.gust_mph, default=None)
    return Coming(tuple(nights), None if peak is None else Reading(peak.gust_mph, part_of_day(peak.at)))
