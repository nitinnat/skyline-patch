from collections import Counter
from dataclasses import dataclass
from datetime import date

from app.farm.visitors import Body
from app.models import Category, LogAction
from app.projects.catalogue import PROJECTS, Project, Step, StepKind
from app.season import Season, season_on, season_start, season_year
from app.weather.service import MEASURABLE_IN

# The days from the first to the one after the last.
Window = tuple[date, date]


@dataclass(frozen=True)
class Facts:
    latitude: float
    # Each plant's first harvest and first flower, as its journal tells them.
    harvests: tuple[tuple[int, Category, date], ...] = ()
    flowers: tuple[tuple[int, date], ...] = ()
    met: tuple[tuple[Body, date], ...] = ()
    placed: int = 0
    # Each batch made in the kitchen: its method and the day it was made.
    jars: tuple[tuple[str, date], ...] = ()
    frost_nights: frozenset[date] = frozenset()
    # Every care log a project counts, each season afresh; `grew` only into bloom.
    logs: tuple[tuple[int, Category, LogAction, date], ...] = ()
    # The days each plot of land was sown as meadow, and each trial, in the bed or ended, reached the age its plant is
    # harvested at.
    meadows: tuple[date, ...] = ()
    trials: tuple[date, ...] = ()
    # Each piece made at the workshop bench: its kind and the day it was made.
    made: tuple[tuple[str, date], ...] = ()
    # Each act sketched: the act, the day it was kept and that day's rain in inches, None where not measured.
    sketches: tuple[tuple[str, date, float | None], ...] = ()
    # The days butterflies emerged from broods on his plants, and young birds of each kind first fledged from a nest box.
    raised: tuple[date, ...] = ()
    fledged: tuple[date, ...] = ()
    honey_jars: int = 0


@dataclass(frozen=True)
class Status:
    steps: tuple[tuple[int, int], ...]
    complete: bool
    year: int | None
    in_season: bool


def months_on(day: date, months: int) -> date:
    month = day.year * 12 + day.month - 1 + months
    return date(month // 12, month % 12 + 1, 1)


def last_run(season: Season, today: date, latitude: float) -> Window:
    """The season's latest run that started on or before today: the one under way, or else the one just past."""
    start = season_start(today)
    while season_on(start, latitude) is not season:
        start = months_on(start, -3)
    return start, months_on(start, 3)


def have(step: Step, facts: Facts, window: Window | None) -> int:
    def within(day: date) -> bool:
        return window is None or window[0] <= day < window[1]

    match step.kind:
        case StepKind.harvest_plants:
            return len({plant for plant, category, day in facts.harvests
                        if within(day) and step.category in (None, category)})
        case StepKind.first_flowers:
            if not step.seasons:
                return sum(map(within, (day for _, day in facts.flowers)))
            years = Counter(
                season_year(day) for _, day in facts.flowers
                if within(day) and season_on(day, facts.latitude) in step.seasons
            )
            return max(years.values(), default=0)
        case StepKind.visitors_met:
            return sum(within(day) and step.body in (None, body) for body, day in facts.met)
        case StepKind.pieces_placed:
            return facts.placed
        case StepKind.jars_made:
            return sum(map(within, (day for _, day in facts.jars)))
        case StepKind.methods_made:
            return len({method for method, day in facts.jars if within(day)})
        case StepKind.frost_nights_sheltered:
            return sum(map(within, facts.frost_nights))
        case StepKind.plants_logged:
            return len({plant for plant, category, action, day in facts.logs
                        if within(day) and action in step.actions and step.category in (None, category)})
        case StepKind.meadow_sown:
            return sum(map(within, facts.meadows))
        case StepKind.trials_finished:
            return sum(map(within, facts.trials))
        case StepKind.pieces_made:
            days = [day for piece, day in facts.made if within(day) and piece == step.piece]
            return len({season_on(day, facts.latitude) for day in days}) if step.each_season else len(days)
        case StepKind.behaviours_sketched:
            return sum(
                within(day) and (not step.acts or act in step.acts) and (not step.wet or (rain or 0) >= MEASURABLE_IN)
                for act, day, rain in facts.sketches
            )
        case StepKind.butterflies_raised:
            return sum(map(within, facts.raised))
        case StepKind.nest_box_fledglings:
            return sum(map(within, facts.fledged))
        case StepKind.honey_jars:
            return facts.honey_jars


def status(project: Project, facts: Facts, today: date) -> Status:
    window = project.season and last_run(project.season, today, facts.latitude)
    steps = tuple((min(have(step, facts, window), step.target), step.target) for step in project.steps)
    return Status(
        steps=steps,
        complete=all(count == target for count, target in steps),
        year=window and window[0].year,
        in_season=not window or today < window[1],
    )


def seasons_kept(claims: dict[tuple[str, int | None], date]) -> dict[Season, date]:
    """The Garden Year: the first day a project of each season was claimed. Nothing in it expires, so a season missed
    one year is kept the next."""
    kept: dict[Season, date] = {}
    for (key, _), on in sorted(claims.items(), key=lambda claim: claim[1]):
        season = PROJECTS[key].season
        if season is not None:
            kept.setdefault(season, on)
    return kept
