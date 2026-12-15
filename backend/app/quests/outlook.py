from collections.abc import Callable, Collection, Sequence
from dataclasses import dataclass
from datetime import date
from enum import StrEnum

from app.catalogue import Entry
from app.models import Stage
from app.quests.economy import RAIN_RESET_IN
from app.quests.rules import DAY, Limit, PlantFacts, PotFacts, Weather, exceeded, rain_reaches, whole
from app.weather.client import DayWeather
from app.weather.conditions import Condition, condition_for
from app.weather.service import OUTLOOK_DAYS


class NoteKind(StrEnum):
    cold = "cold"
    heat = "heat"
    wind = "wind"
    rain = "rain"


@dataclass(frozen=True)
class Note:
    kind: NoteKind
    text: str


@dataclass(frozen=True)
class DayAhead:
    weather: DayWeather
    notes: tuple[Note, ...]


@dataclass(frozen=True)
class Ahead:
    week: tuple[Note, ...]
    days: tuple[DayAhead, ...]


@dataclass(frozen=True)
class ColdCrop:
    key: str
    day: date
    temp_min_f: float


@dataclass(frozen=True)
class LimitNote:
    kind: NoteKind
    figure: str
    figures: str
    unit: str
    reading: Callable[[DayWeather], float]
    wish: str


# A forecast may not arrive, so every note is worded as a likelihood and none asks for anything.
LIMIT_NOTES = {
    Limit.cold: LimitNote(NoteKind.cold, "Low", "Lows", "°F", lambda day: day.temp_min_f, "may want shelter"),
    Limit.heat: LimitNote(NoteKind.heat, "High", "Highs", "°F", lambda day: day.temp_max_f, "may want shade"),
    Limit.wind: LimitNote(NoteKind.wind, "Gusts", "Gusts", " mph", lambda day: day.wind_gust_mph, "may want shelter"),
}
NAMED = 2
MOST_DAYS = OUTLOOK_DAYS // 2 + 1
RAINY = (Condition.drizzle, Condition.rain, Condition.heavy_rain, Condition.storm)


def listed(names: Sequence[str]) -> str:
    shown = names if len(names) <= NAMED + 1 else [*names[:NAMED], f"{len(names) - NAMED} more"]
    named = " and ".join([", ".join(shown[:-1]), shown[-1]] if len(shown) > 1 else shown)
    return named[0].upper() + named[1:]


def past_limits(pots: Sequence[PotFacts], day: DayWeather) -> dict[Limit, list[str]]:
    """The plants out in the weather that the day goes past each limit of, the furthest past first. A pot that is
    sheltered or under glass today is taken to stay there."""
    past: dict[Limit, list[tuple[float, PlantFacts]]] = {limit: [] for limit in LIMIT_NOTES}
    for pot in pots:
        if pot.sheltered or pot.indoor:
            continue
        for plant in pot.plants:
            for limit, by in exceeded(plant, day).items():
                past[limit].append((by, plant))
    return {
        limit: list(dict.fromkeys(plant.name for _, plant in sorted(found, key=lambda hit: (-hit[0], hit[1].id))))
        for limit, found in past.items()
    }


def week_notes(days: Sequence[DayWeather], past: Sequence[dict[Limit, list[str]]]) -> dict[Limit, dict[str, Note]]:
    """For each limit, the note of every plant past it on most of the days. Plants past it on the same days share
    one note, whose figures are those days' alone."""
    notes: dict[Limit, dict[str, Note]] = {}
    for limit, note in LIMIT_NOTES.items():
        spans: dict[tuple[int, ...], list[str]] = {}
        for name in dict.fromkeys(name for found in past for name in found[limit]):
            on = tuple(at for at, found in enumerate(past) if name in found[limit])
            if len(on) >= MOST_DAYS:
                spans.setdefault(on, []).append(name)
        notes[limit] = {}
        for on, names in sorted(spans.items(), key=lambda span: -len(span[0])):
            readings = sorted({whole(note.reading(days[at])) for at in on})
            between = f"{readings[0]} to {readings[-1]}" if len(readings) > 1 else readings[0]
            off = " and ".join(f"{found.day:%A}" for at, found in enumerate(days) if at not in on)
            span = f"every day ahead but {off}" if off else "every day ahead"
            text = f"{note.figures} of about {between}{note.unit} {span}: {listed(names)} {note.wish}."
            notes[limit] |= dict.fromkeys(names, Note(note.kind, text))
    return notes


def rain_note(pots: Sequence[PotFacts], beds: Collection[int], day: DayWeather) -> Note | None:
    """The forecast counts snow in a day's precipitation, and snow is no watering, so a snowy day has no note. A
    day whose sky is rain says so when too little is due to count, so that its sky and its notes agree."""
    sky = None if day.weather_code is None else condition_for(day.weather_code)
    if sky is Condition.snow:
        return None
    reached = {pot.id in beds for pot in pots if pot.plants and rain_reaches(pot, day.day)}
    if not reached:
        return None
    amount = f"{day.precip_in:.2f}".rstrip("0").rstrip(".")
    if day.precip_in < RAIN_RESET_IN:
        if sky not in RAINY:
            return None
        rain = "A trace of rain" if amount == "0" else f"About {amount} in of rain"
        return Note(NoteKind.rain, f"{rain}: likely too little to skip a watering.")
    what = " and ".join(name for name, bed in (("pots", False), ("beds", True)) if bed in reached)
    return Note(NoteKind.rain, f"About {amount} in of rain: {what} the rain reaches can likely skip a watering.")


def days_ahead(pots: Sequence[PotFacts], beds: Collection[int], weather: Weather, today: date) -> Ahead:
    """The forecast days after today, each with what it is likely to mean for the garden. A day the forecast lacks
    is left out, and a day with nothing to say has no notes."""
    days = [weather[day] for offset in range(1, OUTLOOK_DAYS + 1) if (day := today + offset * DAY) in weather]
    past = [past_limits(pots, day) for day in days]
    week = week_notes(days, past)
    found = []
    for day, limits in zip(days, past, strict=True):
        notes = [
            Note(
                note.kind, f"{note.figure} of about {whole(note.reading(day))}{note.unit}: {listed(names)} {note.wish}."
            )
            for limit, note in LIMIT_NOTES.items()
            if (names := [name for name in limits[limit] if name not in week[limit]])
        ]
        if (rain := rain_note(pots, beds, day)) is not None:
            notes.append(rain)
        found.append(DayAhead(day, tuple(notes)))
    return Ahead(tuple(dict.fromkeys(note for notes in week.values() for note in notes.values())), tuple(found))


def cold_crops(crops: Sequence[Entry], weather: Weather, today: date) -> tuple[ColdCrop, ...]:
    """The crops whose cold limit the coldest night from tonight on goes below, read by the same rule as the plants
    already growing, so a crop planted today that the Shelter quest would name is named here first."""
    days = [weather[day] for offset in range(OUTLOOK_DAYS + 1) if (day := today + offset * DAY) in weather]
    if not days:
        return ()
    coldest = min(days, key=lambda day: day.temp_min_f)
    cold = []
    for crop in crops:
        facts = PlantFacts(
            0, crop.name, Stage.seedling, crop.water_interval_days, crop.min_temp_f, crop.max_temp_f,
            crop.max_wind_mph, None,
        )
        if exceeded(facts, coldest).get(Limit.cold):
            cold.append(ColdCrop(crop.key, coldest.day, coldest.temp_min_f))
    return tuple(cold)
