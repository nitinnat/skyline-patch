import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date, timedelta
from typing import Protocol

from app.catalogue.harvest import Harvest
from app.models import Limit, PotSize, QuestKind, Stage, Sun
from app.quests.economy import (
    BRING_OUT_CLEAR_DAYS,
    CHECK_BACK_DAYS,
    FORECAST_REST_MIN_INTERVAL,
    INDOOR_DRYING,
    MAX_INTERVAL_DAYS,
    MIN_INTERVAL_DAYS,
    RAIN_RESET_IN,
    REWARD,
    SHELTERED_SUN_FACTOR,
    SIZE_FACTOR,
    STAGE_FACTOR,
    SUN_FACTOR,
    TRAY_DRYING,
    temp_factor,
)
from app.garden.growth_model import Outlook
from app.journal.tips import SEEN, Symptom
from app.weather.client import DayWeather
from app.weather.figures import Coming


class Limits(Protocol):
    @property
    def min_temp_f(self) -> int: ...
    @property
    def max_temp_f(self) -> int: ...
    @property
    def max_wind_mph(self) -> int: ...


@dataclass(frozen=True)
class PlantFacts:
    id: int
    name: str
    stage: Stage
    water_interval_days: float
    min_temp_f: int
    max_temp_f: int
    max_wind_mph: int
    last_looked_on: date | None
    light: str | None = None
    noticed: tuple[date, Symptom] | None = None
    outlook: Outlook | None = None
    sprouts_on: date | None = None
    # Deciduous, out in winter and not marked Dormant: the farm draws it bare.
    bare: bool = False
    # The harvest there is to take today, as `harvest_now` decides it.
    harvest: Harvest | None = None


@dataclass(frozen=True)
class PotFacts:
    id: int
    size: PotSize
    sheltered: bool
    interval_factor: float
    sun: Sun
    rain_reaches: bool
    plants: tuple[PlantFacts, ...]
    last_watered_on: date | None
    last_soil_wet_on: date | None
    created_on: date | None = None
    sheltered_spans: tuple[tuple[date, date | None], ...] = ()
    indoor: bool = False
    tray: bool = False


@dataclass(frozen=True)
class QuestDraft:
    kind: QuestKind
    pot_id: int
    plant_id: int
    reason: str
    reward_coins: int
    check_back: bool = False
    cause: Limit | None = None
    forecast: str | None = None


Weather = Mapping[date, DayWeather]

DAY = timedelta(days=1)
WINDOW = {
    Sun.N: "north", Sun.NE: "north-east", Sun.E: "east", Sun.SE: "south-east",
    Sun.S: "south", Sun.SW: "south-west", Sun.W: "west", Sun.NW: "north-west",
}
STRONG_WINDOWS = (Sun.S, Sun.SW, Sun.W)
DIM_WINDOWS = (Sun.N, Sun.NE, Sun.NW)


def out_on(pot: PotFacts, day: date) -> bool:
    """Read from the pot's history alone. The sheltered flag speaks only for today, see out_today."""
    if pot.created_on is not None and day < pot.created_on:
        return False
    return not any(start <= day and (end is None or day < end) for start, end in pot.sheltered_spans)


def out_today(pot: PotFacts, today: date) -> bool:
    return not pot.sheltered and out_on(pot, today)


def rain_reaches(pot: PotFacts, day: date) -> bool:
    return not pot.indoor and pot.rain_reaches and out_on(pot, day)


def rained_on(pot: PotFacts, weather: Weather, day: date) -> bool:
    return rain_reaches(pot, day) and day in weather and weather[day].precip_in >= RAIN_RESET_IN


def watering_interval_days(pot: PotFacts, weather: Weather, today: date) -> int:
    """An empty pot has nothing to water, so it gets the longest interval rather than an error. Indoors the soil
    dries slower and the same every day, whatever the weather outside; a greenhouse seed tray's shallow cells dry
    faster."""
    if not pot.plants:
        return MAX_INTERVAL_DAYS
    if pot.indoor:
        drying = TRAY_DRYING if pot.tray else INDOOR_DRYING
    else:
        max_today = None if pot.sheltered or today not in weather else weather[today].temp_max_f
        drying = temp_factor(max_today) * (SHELTERED_SUN_FACTOR if pot.sheltered else SUN_FACTOR[pot.sun])
    days = (
        min(plant.water_interval_days * STAGE_FACTOR[plant.stage] for plant in pot.plants)
        * SIZE_FACTOR[pot.size]
        * drying
        * pot.interval_factor
    )
    return round(min(max(days, MIN_INTERVAL_DAYS), MAX_INTERVAL_DAYS))


def last_wet_on(pot: PotFacts, weather: Weather, today: date) -> date | None:
    if not pot.plants:
        return None
    wet = [day for day in weather if day < today and rained_on(pot, weather, day)]
    if pot.last_watered_on is not None:
        wet.append(pot.last_watered_on)
    return max(wet, default=None)


def can_wait_for_rain(pot: PotFacts, weather: Weather, today: date) -> bool:
    """A forecast may not arrive, so a pot watered daily, past its interval or never wet is not made to wait on one."""
    wet = last_wet_on(pot, weather, today)
    interval = watering_interval_days(pot, weather, today)
    return wet is not None and interval >= FORECAST_REST_MIN_INTERVAL and (today - wet).days <= interval


def rest_reason(pot: PotFacts, weather: Weather, today: date) -> str | None:
    if not pot.plants:
        return None
    if pot.last_soil_wet_on in (today, today - DAY):
        return "You found the soil still wet."
    if not out_today(pot, today):
        return None
    if rained_on(pot, weather, today - DAY):
        return "Rain reached this pot yesterday."
    if rained_on(pot, weather, today) and can_wait_for_rain(pot, weather, today):
        return "Rain is expected today."
    return None


def water_due(pot: PotFacts, weather: Weather, today: date) -> bool:
    if not pot.plants or rest_reason(pot, weather, today) is not None:
        return False
    wet = last_wet_on(pot, weather, today)
    return wet is None or (today - wet).days >= watering_interval_days(pot, weather, today)


def whole(value: float) -> int:
    """Half up, as the Weather sheet rounds in the browser, so a quest quotes a figure the owner can see there."""
    return math.floor(value + 0.5)


@dataclass(frozen=True)
class Breach:
    """How far the weather goes past one of a plant's limits: `forecast` says the weather, `limit` the plant's."""

    by: float
    cause: Limit
    forecast: str
    limit: str
    joint: str = ","

    @property
    def reason(self) -> str:
        return f"{self.forecast}{self.joint} {self.limit}."


def breach(plant: PlantFacts, weather: Weather, today: date, coming: Coming | None = None) -> Breach | None:
    """The plant's first breached limit. The hours `coming` name the night and the time of day; without them the
    day's figures stand in."""
    now = weather.get(today)
    if coming is None:
        low = min((weather[day].temp_min_f for day in (today, today + DAY) if day in weather), default=None)
        cold = None if low is None else (low, f"Low of {whole(low)}°F coming", ",")
    else:
        night = min(coming.nights, key=lambda reading: reading.value, default=None)
        cold = None if night is None else (night.value, f"Down to {whole(night.value)}°F {night.when}", ";")
    if cold is not None and cold[0] < plant.min_temp_f:
        return Breach(
            plant.min_temp_f - cold[0], Limit.cold, cold[1], f"it suffers below {plant.min_temp_f}°F", cold[2]
        )
    if now is not None and now.temp_max_f > plant.max_temp_f:
        return Breach(
            now.temp_max_f - plant.max_temp_f,
            Limit.heat,
            f"High of {whole(now.temp_max_f)}°F today",
            f"it suffers above {plant.max_temp_f}°F",
        )
    if coming is None:
        gust = None if now is None else (now.wind_gust_mph, f"Gusts of {whole(now.wind_gust_mph)} mph today", ",")
    else:
        peak = coming.gust
        gust = None if peak is None else (peak.value, f"Gusts to {whole(peak.value)} mph {peak.when}", ";")
    if gust is not None and gust[0] > plant.max_wind_mph:
        return Breach(
            gust[0] - plant.max_wind_mph, Limit.wind, gust[1], f"it suffers above {plant.max_wind_mph} mph", gust[2]
        )
    return None


def protect_reason(
    pot: PotFacts, weather: Weather, today: date, coming: Coming | None = None
) -> tuple[int, Breach] | None:
    if pot.sheltered or pot.indoor:
        return None
    found = {plant.id: hit for plant in pot.plants if (hit := breach(plant, weather, today, coming)) is not None}
    if not found:
        return None
    plant_id = min(found, key=lambda plant_id: (-found[plant_id].by, plant_id))
    return plant_id, found[plant_id]


def exceeded(plant: Limits, day: DayWeather) -> dict[Limit, float]:
    """Each of the plant's limits the day goes past, and by how much."""
    over = {
        Limit.cold: plant.min_temp_f - day.temp_min_f,
        Limit.heat: day.temp_max_f - plant.max_temp_f,
        Limit.wind: day.wind_gust_mph - plant.max_wind_mph,
    }
    return {limit: by for limit, by in over.items() if by > 0}


def within_limits(plant: PlantFacts, day: DayWeather) -> bool:
    return not exceeded(plant, day)


def bring_out_ready(pot: PotFacts, weather: Weather, today: date) -> bool:
    if pot.indoor or not pot.sheltered or not pot.plants or (today, None) in pot.sheltered_spans:
        return False
    days = [weather.get(today + n * DAY) for n in range(BRING_OUT_CLEAR_DAYS)]
    return all(day is not None and within_limits(plant, day) for day in days for plant in pot.plants)


def light_note(light: str | None, window: Sun) -> str | None:
    """`light` is the care profile's: full_sun, part_sun or shade. `window` is the way the room's window faces."""
    facing = WINDOW[window]
    if light == "full_sun":
        if window in STRONG_WINDOWS:
            return f"Its {facing} window gives it the sun it likes."
        if window in DIM_WINDOWS:
            return f"The {facing} window is dim for it, so a sunnier window would help."
        return f"The {facing} window is a little soft for it, so the brightest spot on the sill suits it."
    if light == "part_sun":
        if window in STRONG_WINDOWS:
            return f"Its {facing} window suits it, a step back from the glass on hot afternoons."
        return f"Its {facing} window light suits it."
    if light == "shade":
        if window in STRONG_WINDOWS:
            return f"Keep it back from the {facing} window's direct sun."
        return f"Its soft {facing} window light suits it."
    return None


def look_in_reason(pot: PotFacts, plant: PlantFacts) -> str:
    asked = f"How does the {plant.name} look today?"
    note = light_note(plant.light, pot.sun) if pot.indoor and not pot.tray else None
    return f"{asked} {note}" if note else asked


def least_recently_seen(pots: Sequence[PotFacts]) -> tuple[PotFacts, PlantFacts] | None:
    return min(
        ((pot, plant) for pot in pots for plant in pot.plants),
        key=lambda found: (found[1].last_looked_on or date.min, found[1].id),
        default=None,
    )


def check_back_due(pots: Sequence[PotFacts], today: date) -> tuple[PotFacts, PlantFacts] | None:
    """`noticed` is the day and symptom of a look closer the gardener has not yet checked back on."""
    return min(
        (
            (pot, plant)
            for pot in pots
            for plant in pot.plants
            if plant.noticed is not None and (today - plant.noticed[0]).days >= CHECK_BACK_DAYS
        ),
        key=lambda found: (found[1].noticed, found[1].id),
        default=None,
    )


def check_back_reason(plant: PlantFacts) -> str:
    return f"Is the {plant.name} perking up? A few days ago you noticed {SEEN[plant.noticed[1]]}."


def growth_reason(plant: PlantFacts, today: date) -> tuple[date, str] | None:
    """Asks once when the growth model's date for a milestone arrives, and never once the harvest window has
    passed: a plant that is slower than the estimate is never chased. Seeds in a tray are asked after once they are
    expected up, unless the gardener has already said they are. A harvest is asked after only where there is one to
    take today, so a fruiting plant not yet marked in flower is asked whether it flowers instead."""
    seen = plant.last_looked_on or date.min
    if plant.sprouts_on and seen < plant.sprouts_on <= today:
        return plant.sprouts_on, f"Any sprouts yet? The {plant.name} you sowed should be coming up about now."
    found = plant.outlook
    if found is None or (found.harvest_until is not None and found.harvest_until < today):
        return None
    if found.harvest_on and plant.harvest and seen < found.harvest_on <= today:
        return found.harvest_on, f"Your {plant.name} may be ready to harvest about now; have a look."
    if found.flowers_on and plant.stage is not Stage.blooming and seen < found.flowers_on <= today:
        return found.flowers_on, f"Your {plant.name} may be flowering about now; have a look."
    return None


def growth_due(pots: Sequence[PotFacts], today: date) -> tuple[PotFacts, PlantFacts] | None:
    return min(
        ((pot, plant) for pot in pots for plant in pot.plants if growth_reason(plant, today) is not None),
        key=lambda found: (growth_reason(found[1], today), found[1].id),
        default=None,
    )


def draft(kind: QuestKind, pot_id: int, plant_id: int, reason: str) -> QuestDraft:
    return QuestDraft(kind, pot_id, plant_id, reason, REWARD[kind])


def last_wet_note(pot: PotFacts, weather: Weather, today: date) -> str:
    wet = last_wet_on(pot, weather, today)
    if wet is None:
        return "No watering logged yet."
    ago = (today - wet).days
    when = "yesterday" if ago == 1 else f"on {wet:%A}" if ago < 7 else f"{ago} days ago"
    interval = watering_interval_days(pot, weather, today)
    return (
        f"{'Last watered' if wet == pot.last_watered_on else 'Rain reached it'} {when}. "
        f"{'Indoors' if pot.indoor else 'In this weather'} it usually goes about "
        f"{'a day' if interval == 1 else f'{interval} days'} between waterings."
    )


def water_reason(pot: PotFacts, plant: PlantFacts, weather: Weather, today: date) -> str:
    """No stage changes by itself: a bare plant is told what Dormant would do, and the owner decides. A pot follows its
    thirstiest plant, so Dormant is offered only when it would space the pot's watering out."""
    note = last_wet_note(pot, weather, today)
    if not plant.bare:
        return f"{note} Check the soil first."
    reason = f"{note} The {plant.name} rests bare through winter and drinks little then, so check the soil first."
    resting = replace(
        pot, plants=tuple(replace(other, stage=Stage.dormant) if other is plant else other for other in pot.plants)
    )
    if watering_interval_days(resting, weather, today) > watering_interval_days(pot, weather, today):
        return f"{reason} Marked Dormant, it is asked for water less often."
    return reason


def generate_quests(
    pots: Sequence[PotFacts], weather: Weather, today: date, coming: Coming | None = None
) -> list[QuestDraft]:
    drafts = []
    for pot in pots:
        if not pot.plants:
            continue
        first = min(pot.plants, key=lambda plant: plant.id)
        if water_due(pot, weather, today):
            drafts.append(draft(QuestKind.water, pot.id, first.id, water_reason(pot, first, weather, today)))
        if (protect := protect_reason(pot, weather, today, coming)) is not None:
            plant_id, hit = protect
            drafts.append(
                replace(draft(QuestKind.protect, pot.id, plant_id, hit.reason), cause=hit.cause, forecast=hit.forecast)
            )
        elif bring_out_ready(pot, weather, today):
            drafts.append(
                draft(QuestKind.bring_out, pot.id, first.id, "The forecast is clear for the next three days.")
            )
    if (due := check_back_due(pots, today)) is not None:
        pot, plant = due
        drafts.append(replace(draft(QuestKind.look_in, pot.id, plant.id, check_back_reason(plant)), check_back=True))
    elif (grown := growth_due(pots, today)) is not None:
        pot, plant = grown
        drafts.append(draft(QuestKind.look_in, pot.id, plant.id, growth_reason(plant, today)[1]))
    elif (look := least_recently_seen(pots)) is not None:
        drafts.append(draft(QuestKind.look_in, look[0].id, look[1].id, look_in_reason(*look)))
    return drafts
