from collections.abc import Collection, Sequence
from dataclasses import dataclass
from datetime import date
from enum import StrEnum

from app.quests.rules import DAY, Limit, PlantFacts, PotFacts, Weather, exceeded, rained_on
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


# A forecast may not arrive, so every note is worded as a likelihood and none asks for anything.
LIMIT_NOTES = {
    Limit.cold: (NoteKind.cold, lambda day: f"Low of about {round(day.temp_min_f)}°F", "may want shelter"),
    Limit.heat: (NoteKind.heat, lambda day: f"High of about {round(day.temp_max_f)}°F", "may want shade"),
    Limit.wind: (NoteKind.wind, lambda day: f"Gusts of about {round(day.wind_gust_mph)} mph", "may want shelter"),
}
NAMED = 2


def listed(names: Sequence[str]) -> str:
    if len(names) <= NAMED:
        return " and ".join(names)
    return f"{', '.join(names[:NAMED])} and {len(names) - NAMED} more"


def limit_notes(pots: Sequence[PotFacts], day: DayWeather) -> list[Note]:
    """Names the plants out in the weather that the day goes past a limit of, the furthest past first. A pot that
    is sheltered or under glass today is taken to stay there."""
    past: dict[Limit, list[tuple[float, PlantFacts]]] = {limit: [] for limit in LIMIT_NOTES}
    for pot in pots:
        if pot.sheltered or pot.indoor:
            continue
        for plant in pot.plants:
            for limit, by in exceeded(plant, day).items():
                past[limit].append((by, plant))
    notes = []
    for limit, (kind, figure, wish) in LIMIT_NOTES.items():
        ranked = sorted(past[limit], key=lambda found: (-found[0], found[1].id))
        if names := list(dict.fromkeys(plant.name for _, plant in ranked)):
            named = listed(names)
            notes.append(Note(kind, f"{figure(day)}: {named[0].upper()}{named[1:]} {wish}."))
    return notes


def rain_note(pots: Sequence[PotFacts], beds: Collection[int], weather: Weather, day: DayWeather) -> Note | None:
    """The forecast counts snow in a day's precipitation, and snow is no watering, so a snowy day has no note."""
    if day.weather_code is not None and condition_for(day.weather_code) is Condition.snow:
        return None
    reached = {pot.id in beds for pot in pots if pot.plants and rained_on(pot, weather, day.day)}
    if not reached:
        return None
    what = " and ".join(name for name, bed in (("pots", False), ("beds", True)) if bed in reached)
    amount = f"{day.precip_in:.2f}".rstrip("0").rstrip(".")
    return Note(NoteKind.rain, f"About {amount} in of rain: {what} the rain reaches can likely skip a watering.")


def days_ahead(pots: Sequence[PotFacts], beds: Collection[int], weather: Weather, today: date) -> list[DayAhead]:
    """The forecast days after today, each with what it is likely to mean for the garden. A day the forecast lacks
    is left out, and a day with nothing to say has no notes."""
    found = []
    for offset in range(1, OUTLOOK_DAYS + 1):
        day = weather.get(today + offset * DAY)
        if day is None:
            continue
        notes = limit_notes(pots, day)
        if (rain := rain_note(pots, beds, weather, day)) is not None:
            notes.append(rain)
        found.append(DayAhead(day, tuple(notes)))
    return found
