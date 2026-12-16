from dataclasses import dataclass
from datetime import date, timedelta
from enum import StrEnum

from app.catalogue import Entry
from app.catalogue.schemas import Days
from app.garden.growth_model import middle
from app.models import Limit
from app.trials.growth import TrialGrowth
from app.trials.stress import Stress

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


def breaches(stress: list[Stress]) -> list[Breach]:
    """The trial's stress days gathered by the limit they went past."""
    figures = {limit: [one.figure for one in stress if one.limit is limit] for limit in Limit}
    return [
        Breach(limit, len(found), min(found) if limit is Limit.cold else max(found))
        for limit, found in figures.items()
        if found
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


def judge(entry: Entry, grown: TrialGrowth, stress: list[Stress], today: date) -> Judged:
    """A trial's verdict from its own facts: its milestones against the catalogue's typical days, how much of its
    weather was warm enough to grow in, and the stored days that went past its limits."""
    found, reached = breaches(stress), milestones(entry, grown, today)
    reasons = [f"{WHEN[m.name]} at {m.age} days old; typically {typical_days(m.typical)}" for m in reached]
    if grown.days:
        reasons.append(f"{grown.grown_days} of {counted(grown.days, 'day')} warm enough to grow in full")
    reasons += [breach_line(entry, breach) for breach in found]
    return Judged(verdict(grown, found, reached, ready(grown, today)), reasons)
