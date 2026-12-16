from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, timedelta
from enum import StrEnum

from app.catalogue import Entry
from app.catalogue.schemas import Days
from app.garden.growth_model import middle
from app.models import Limit
from app.trials.growth import TrialGrowth
from app.weather.client import DayWeather

# A limit gone past on this many days marks the trial as having struggled with it.
STRUGGLED_DAYS = 3
# A milestone reached this much later than the catalogue's latest typical day is slow.
SLOW_BY = 1.25
# Short of any milestone, a trial whose weather grew it in full on less than this share of its days is slow.
SLOW_SHARE = 0.75


class Verdict(StrEnum):
    well = "well"
    slow = "slow"
    cold = "cold"
    heat = "heat"
    wind = "wind"
    unfinished = "unfinished"


@dataclass(frozen=True)
class Breach:
    """`worst` is the furthest past the limit the weather went: the coldest night, the hottest day, the strongest gust."""

    limit: Limit
    days: int
    worst: float


@dataclass(frozen=True)
class Milestone:
    """`age` counts from sowing, as the catalogue's `typical` days do, for seedlings planted out too."""

    name: str
    age: int
    typical: Days


@dataclass(frozen=True)
class Judged:
    verdict: Verdict
    reasons: list[str]


def breaches(entry: Entry, recorded: Mapping[date, DayWeather], went_in: date, today: date) -> list[Breach]:
    """The stored days since the trial went in that went past each of its limits."""
    days = [day for on, day in recorded.items() if went_in <= on < today]
    found = {
        Limit.cold: [day.temp_min_f for day in days if day.temp_min_f < entry.min_temp_f],
        Limit.heat: [day.temp_max_f for day in days if day.temp_max_f > entry.max_temp_f],
        Limit.wind: [day.wind_gust_mph for day in days if day.wind_gust_mph > entry.max_wind_mph],
    }
    return [
        Breach(limit, len(figures), min(figures) if limit is Limit.cold else max(figures))
        for limit, figures in found.items()
        if figures
    ]


def milestones(entry: Entry, grown: TrialGrowth, today: date) -> list[Milestone]:
    growth = entry.growth
    sown = grown.up_on - timedelta(days=round(middle(growth.germinate_days) or 0))
    named = (("flowers", grown.flowers_on, growth.flower_days), ("harvest", grown.harvest_on, growth.harvest_days))
    return [Milestone(name, (on - sown).days, typical) for name, on, typical in named if on and on <= today and typical]


def ready(grown: TrialGrowth, today: date) -> bool:
    return grown.harvest_on is not None and grown.harvest_on <= today


def verdict(grown: TrialGrowth, found: list[Breach], reached: list[Milestone], at_harvest: bool) -> Verdict:
    """The limit it struggled with most, else whether its milestones came slow, never a score."""
    struggled = [breach for breach in found if breach.days >= STRUGGLED_DAYS]
    if struggled:
        return Verdict(max(struggled, key=lambda breach: breach.days).limit)
    if reached:
        slow = any(milestone.age > milestone.typical[1] * SLOW_BY for milestone in reached)
    else:
        slow = grown.grown_days < SLOW_SHARE * grown.days
    if slow:
        return Verdict.slow
    return Verdict.well if at_harvest else Verdict.unfinished


def counted(n: int, word: str) -> str:
    return f"{n} {word}" if n == 1 else f"{n} {word}s"


def typical_days(days: Days) -> str:
    low, high = days
    return f"{low} days" if low == high else f"{low} to {high} days"


WHEN = {"flowers": "First flowers", "harvest": "Ready to harvest"}


def breach_line(entry: Entry, breach: Breach) -> str:
    worst = round(breach.worst)
    if breach.limit is Limit.cold:
        return f"{counted(breach.days, 'night')} below its {entry.min_temp_f}°F limit, down to {worst}°F"
    if breach.limit is Limit.heat:
        return f"{counted(breach.days, 'day')} above its {entry.max_temp_f}°F limit, up to {worst}°F"
    return f"{counted(breach.days, 'day')} of gusts above its {entry.max_wind_mph} mph limit, up to {worst} mph"


def judge(entry: Entry, grown: TrialGrowth, recorded: Mapping[date, DayWeather], went_in: date, today: date) -> Judged:
    """A trial's verdict from its own facts: its milestones against the catalogue's typical days, how much of its
    weather was warm enough to grow in, and the stored days that went past its limits."""
    found, reached = breaches(entry, recorded, went_in, today), milestones(entry, grown, today)
    reasons = [f"{WHEN[m.name]} at {m.age} days old; typically {typical_days(m.typical)}" for m in reached]
    if grown.days:
        reasons.append(f"{grown.grown_days} of {counted(grown.days, 'day')} warm enough to grow in full")
    reasons += [breach_line(entry, breach) for breach in found]
    return Judged(verdict(grown, found, reached, ready(grown, today)), reasons)
