import calendar
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, timedelta
from enum import StrEnum

from app.catalogue.schemas import Days, Growth
from app.garden.climate import Typical, mean_f
from app.garden.growth import GROWTH
from app.models import Stage
from app.weather.client import DayWeather

DAY = timedelta(days=1)
# A day whose mean sits this far above the plant's cold limit grows a full day; cooler days grow a share of one.
FULL_DAY_ABOVE_F = 20
HORIZON = timedelta(days=7300)
# A date may wait out this many slow days of typical weather and still be named to the day.
LEAN_DAYS = 14
PARTS = ("early", "mid", "late")
YEAR = timedelta(days=365)


class Footing(StrEnum):
    """What a date rests on beyond the plant's typical growing times, which sets how closely it may be named:
    `times` to the day, `records` (slow days the garden has recorded in the same weeks of a year) to a part of the
    month, `seasons` (slow days guessed from the normal for the latitude) to the month. `stalled` has no date: the
    guessed seasons put a milestone the plant could reach within a year more than a year off."""

    times = "times"
    records = "records"
    seasons = "seasons"
    stalled = "stalled"


@dataclass(frozen=True)
class Outlook:
    """An estimate only: the gardener's confirmed stage always wins. `seasonal` outlooks come from the plant's
    flowering and harvest months, so their dates are month starts and ends. A date on or after `rough_from` rests
    on `Footing.records` and one on or after `guess_from` on `Footing.seasons`. `stalled` says a milestone has no
    date because the cold puts it too far off to guess."""

    stage: Stage
    flowers_on: date | None
    harvest_on: date | None
    harvest_until: date | None
    seasonal: bool = False
    all_year: bool = False
    rough_from: date | None = None
    guess_from: date | None = None
    stalled: bool = False


def middle(days: Days | None) -> float | None:
    return None if days is None else sum(days) / 2


def share_of_day(mean: float, cold_limit_f: int) -> float:
    return min(max((mean - cold_limit_f) / FULL_DAY_ABOVE_F, 0.0), 1.0)


def growth_rate(day: DayWeather | None, cold_limit_f: int) -> float:
    return 1.0 if day is None else share_of_day(mean_f(day), cold_limit_f)


def pace(
    day: date, temps: Mapping[date, DayWeather], cold_limit_f: int, typical: Typical | None
) -> tuple[float, Footing]:
    """The share of a day's growth on `day`, and what a slow day rests on other than weather the garden has."""
    if day in temps or typical is None:
        return growth_rate(temps.get(day), cold_limit_f), Footing.times
    usual = typical(day)
    grown = share_of_day(usual.mean_f, cold_limit_f)
    if grown == 1:
        return grown, Footing.times
    return grown, Footing.records if usual.recorded else Footing.seasons


def age_at_stage(growth: Growth, stage: Stage) -> float | None:
    """How many days from sowing a plant is when it enters `stage`, taken at the start of the stage so a plant
    whose age is unknown is never expected early."""
    germinated = middle(growth.germinate_days) or 0.0
    if stage is Stage.seedling:
        return germinated
    if stage is Stage.growing:
        return middle(growth.transplant_days) or germinated
    if stage is Stage.blooming:
        return middle(growth.flower_days)
    return None


def reaching(
    age: float,
    target: float,
    since: date,
    temps: Mapping[date, DayWeather],
    cold_limit_f: int,
    typical: Typical | None,
) -> tuple[date | None, Footing]:
    """The day `age` reaches `target`, None when it is beyond the horizon, and what the walk there rests on."""
    day, slow = since, dict.fromkeys(Footing, 0)
    while age < target and day - since <= HORIZON:
        grown, footing = pace(day, temps, cold_limit_f, typical)
        slow[footing] += 1
        age += grown
        day += DAY
    if slow[Footing.seasons] > LEAN_DAYS:
        footing = Footing.seasons
    elif slow[Footing.seasons] + slow[Footing.records] > LEAN_DAYS:
        footing = Footing.records
    else:
        footing = Footing.times
    return (day if age >= target else None), footing


def expected_stage(growth: Growth, confirmed: Stage, age: float) -> Stage:
    blooms, transplanted = middle(growth.flower_days) or middle(growth.harvest_days), middle(growth.transplant_days)
    if blooms is not None and age >= blooms:
        model = Stage.blooming
    elif transplanted is not None and age >= transplanted:
        model = Stage.growing
    else:
        model = Stage.seedling
    return max(confirmed, model, key=GROWTH.index)


def by_days(
    growth: Growth,
    stage: Stage,
    since: date,
    today: date,
    temps: Mapping[date, DayWeather],
    cold_limit_f: int,
    typical: Typical | None,
) -> Outlook | None:
    start = age_at_stage(growth, stage)
    flower, harvest = middle(growth.flower_days), middle(growth.harvest_days)
    if start is None or (flower is None and harvest is None):
        return None

    def on(target: float | None) -> tuple[date | None, Footing]:
        if target is None:
            return None, Footing.times
        day, footing = reaching(start, target, since, temps, cold_limit_f, typical)
        if footing is Footing.seasons and target - start <= YEAR.days and (day is None or day - today > YEAR):
            return None, Footing.stalled
        return day, footing

    def first(*footings: Footing) -> date | None:
        return min((day for day, footing in reached if day and footing in footings), default=None)

    age = start + sum(pace(since + n * DAY, temps, cold_limit_f, typical)[0] for n in range((today - since).days))
    reached = (flowers_on, _), (harvest_on, _) = on(flower), on(harvest)
    window = middle(growth.harvest_window_days)
    return Outlook(
        expected_stage(growth, stage, age),
        flowers_on,
        harvest_on,
        harvest_on + timedelta(days=window) if harvest_on and window is not None else None,
        rough_from=first(Footing.records, Footing.seasons),
        guess_from=first(Footing.seasons),
        stalled=any(footing is Footing.stalled for _, footing in reached),
    )


def month_end(year: int, month: int) -> date:
    return date(year, month, calendar.monthrange(year, month)[1])


def season(months: list[int], today: date) -> tuple[date, date] | None:
    """The run of months that is under way today, else the next one to begin, as its first and last day. A plant
    in season all year has no run to name."""
    taken = set(months)
    if len(taken) == 12:
        return None
    runs = []
    for start in taken - {(month % 12) + 1 for month in taken}:
        length = next(n for n in range(1, 13) if (start + n - 1) % 12 + 1 not in taken)
        last = (start + length - 2) % 12 + 1
        for year in (today.year - 1, today.year, today.year + 1):
            runs.append((date(year, start, 1), month_end(year + (last < start), last)))
    return min((run for run in runs if run[1] >= today), default=None)


def in_hemisphere(months: list[int] | None, south: bool) -> list[int] | None:
    """The catalogue's northern months, moved six on for a garden in the south."""
    if months is None or not south:
        return months
    return [(month + 5) % 12 + 1 for month in months]


def by_season(growth: Growth, today: date, south: bool) -> Outlook | None:
    flowering, harvesting = in_hemisphere(growth.flower_months, south), in_hemisphere(growth.harvest_months, south)
    flowers = season(flowering, today) if flowering else None
    harvest = season(harvesting, today) if harvesting else None
    all_year = harvesting is not None and len(set(harvesting)) == 12
    if flowers is None and harvest is None and not all_year:
        return None
    in_season = all_year or any(run is not None and run[0] <= today for run in (flowers, harvest))
    return Outlook(
        Stage.blooming if in_season else Stage.growing,
        flowers and flowers[0],
        harvest and harvest[0],
        harvest and harvest[1],
        seasonal=True,
        all_year=all_year,
    )


def outlook(
    growth: Growth | None,
    stage: Stage,
    since: date,
    today: date,
    temps: Mapping[date, DayWeather],
    cold_limit_f: int,
    south: bool = False,
    typical: Typical | None = None,
) -> Outlook | None:
    """`stage` is the gardener's confirmed stage and `since` the day it was set. `temps` holds the days of weather
    the plant grew through. A day missing from it grows as the `typical` mean temperature for that day allows, and
    as a full growing day when there is no `typical`, as for a plant indoors."""
    if growth is None:
        return None
    if (growth.flower_months or growth.harvest_months) and stage is not Stage.seedling:
        return by_season(growth, today, south)
    return by_days(growth, stage, since, today, temps, cold_limit_f, typical)


def footing_on(found: Outlook, day: date) -> Footing:
    if found.guess_from and day >= found.guess_from:
        return Footing.seasons
    if found.rough_from and day >= found.rough_from:
        return Footing.records
    return Footing.times


def milestone(found: Outlook, stage: Stage, today: date) -> tuple[str, date] | None:
    """The next thing to tell the gardener about, and its date."""
    if found.harvest_on and found.harvest_on > today:
        return "harvest", found.harvest_on
    if found.flowers_on and found.flowers_on > today and stage is not Stage.blooming:
        return "flowers", found.flowers_on
    if found.harvest_until and found.harvest_until >= today:
        return "until", found.harvest_until
    return None


def expected_footing(found: Outlook, stage: Stage, today: date) -> Footing | None:
    """What the date in `expected_line` rests on, or `stalled` where the cold leaves it no date to give."""
    if found.all_year:
        return Footing.times
    named = milestone(found, stage, today)
    if named is None:
        return Footing.stalled if found.stalled else None
    return footing_on(found, named[1])


def around(found: Outlook, day: date, today: date) -> str:
    """`day` named only as closely as what it rests on allows."""
    footing = footing_on(found, day)
    if found.seasonal or footing is Footing.seasons:
        named, year = f"{day:%B}", f" {day.year}"
    elif footing is Footing.records:
        named, year = f"{PARTS[min((day.day - 1) // 10, 2)]} {day:%B}", f" {day.year}"
    else:
        named, year = f"{day:%B} {day.day}", f", {day.year}"
    return named if day.year == today.year else named + year


def expected_line(found: Outlook, stage: Stage, fruiting: bool, today: date) -> str | None:
    first, crop = "" if found.seasonal else "first ", "fruit" if fruiting else "harvest"
    if found.all_year:
        return f"{crop} through the year"
    named = milestone(found, stage, today)
    if named is None:
        return None
    what, day = named
    if what == "harvest":
        return f"{first}{crop} around {around(found, day, today)}"
    if what == "flowers":
        return f"{first}flowers around {around(found, day, today)}"
    return f"{'picking' if fruiting else 'harvest'} time, until around {around(found, day, today)}"
