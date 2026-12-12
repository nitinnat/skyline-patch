import calendar
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, timedelta

from app.catalogue.schemas import Days, Growth
from app.garden.climate import Typical, mean_f
from app.garden.growth import GROWTH
from app.models import Stage
from app.weather.client import DayWeather

DAY = timedelta(days=1)
# A day whose mean sits this far above the plant's cold limit grows a full day; cooler days grow a share of one.
FULL_DAY_ABOVE_F = 20
HORIZON = timedelta(days=7300)
# A date that waits out more slow days of typical weather than this is named by its part of the month only.
LEAN_DAYS = 14
PARTS = ("early", "mid", "late")


@dataclass(frozen=True)
class Outlook:
    """An estimate only: the gardener's confirmed stage always wins. `seasonal` outlooks come from the plant's
    flowering and harvest months, so their dates are month starts and ends. A date on or after `rough_from` leans
    on typical weather for the season, where the days before it had recorded or forecast weather."""

    stage: Stage
    flowers_on: date | None
    harvest_on: date | None
    harvest_until: date | None
    seasonal: bool = False
    all_year: bool = False
    rough_from: date | None = None


def middle(days: Days | None) -> float | None:
    return None if days is None else sum(days) / 2


def share_of_day(mean: float, cold_limit_f: int) -> float:
    return min(max((mean - cold_limit_f) / FULL_DAY_ABOVE_F, 0.0), 1.0)


def growth_rate(day: DayWeather | None, cold_limit_f: int) -> float:
    return 1.0 if day is None else share_of_day(mean_f(day), cold_limit_f)


def pace(day: date, temps: Mapping[date, DayWeather], cold_limit_f: int, typical: Typical | None) -> float:
    if day in temps or typical is None:
        return growth_rate(temps.get(day), cold_limit_f)
    return share_of_day(typical(day), cold_limit_f)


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
) -> tuple[date | None, bool]:
    """The day `age` reaches `target`, and whether getting there leans on typical weather."""
    day, leaned = since, 0
    while age < target:
        if day - since > HORIZON:
            return None, False
        grown = pace(day, temps, cold_limit_f, typical)
        leaned += day not in temps and grown < 1
        age += grown
        day += DAY
    return day, leaned > LEAN_DAYS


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

    def on(target: float | None) -> tuple[date | None, bool]:
        return (None, False) if target is None else reaching(start, target, since, temps, cold_limit_f, typical)

    age = start + sum(pace(since + n * DAY, temps, cold_limit_f, typical) for n in range((today - since).days))
    reached = (flowers_on, _), (harvest_on, _) = on(flower), on(harvest)
    window = middle(growth.harvest_window_days)
    return Outlook(
        expected_stage(growth, stage, age),
        flowers_on,
        harvest_on,
        harvest_on + timedelta(days=window) if harvest_on and window is not None else None,
        rough_from=min((day for day, rough in reached if rough), default=None),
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


def by_season(growth: Growth, today: date, south: bool) -> Outlook | None:
    def shifted(months: list[int] | None) -> list[int] | None:
        if months is None or not south:
            return months
        return [(month + 5) % 12 + 1 for month in months]

    flowering, harvesting = shifted(growth.flower_months), shifted(growth.harvest_months)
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


def expected_line(found: Outlook, stage: Stage, fruiting: bool, today: date) -> str | None:
    def around(day: date) -> str:
        if found.seasonal:
            return f"{day:%B}"
        if found.rough_from and day >= found.rough_from:
            named, year = f"{PARTS[min((day.day - 1) // 10, 2)]} {day:%B}", f" {day.year}"
        else:
            named, year = f"{day:%B} {day.day}", f", {day.year}"
        return named if day.year == today.year else named + year

    first, crop = "" if found.seasonal else "first ", "fruit" if fruiting else "harvest"
    if found.all_year:
        return f"{crop} through the year"
    if found.harvest_on and found.harvest_on > today:
        return f"{first}{crop} around {around(found.harvest_on)}"
    if found.flowers_on and found.flowers_on > today and stage is not Stage.blooming:
        return f"{first}flowers around {around(found.flowers_on)}"
    if found.harvest_until and found.harvest_until >= today:
        return f"{'picking' if fruiting else 'harvest'} time, until around {around(found.harvest_until)}"
    return None
