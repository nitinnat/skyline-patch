import re
from datetime import date, datetime
from typing import Annotated, Literal, Self

from pydantic import BaseModel, BeforeValidator, Field, StringConstraints, computed_field, model_validator

from app.catalogue import get as catalogue_entry
from app.catalogue.harvest import Harvest, ends_with_harvest, growth_of, harvest_of
from app.catalogue.propagation import Propagation, propagation_of
from app.farm.catalogue import unlocked_between
from app.garden.growth_model import Footing
from app.garden.schemas import Note, Out, PlantLook, Progress, on_profile
from app.ids import RowId
from app.models import AreaKind, Limit, LogAction, PotSize, QuestKind, QuestStatus, Room, Stage, Sun
from app.quests.economy import level_progress
from app.quests.outlook import NoteKind
from app.weather.conditions import Condition


class GardenToday(Out):
    name: str
    coins: int


class WeatherToday(Out):
    temp_min_f: float
    temp_max_f: float
    precip_in: float
    wind_gust_mph: float


class OutlookNote(Out):
    kind: NoteKind
    text: str


class OutlookDay(WeatherToday):
    """`temp_min_f` is the low of the night that starts on `day`, 6 pm to 9 am, where the hours cover it, and the day's
    own low beyond them. `sky` is null when the forecast did not say."""

    day: date
    sky: Condition | None
    notes: list[OutlookNote]


class ColdCropOut(Out):
    key: str
    day: date
    temp_min_f: float


class OutlookOut(BaseModel):
    """`week` is what holds on most of the days, said once and left out of each day's notes. `cold` names each bed
    crop the coldest night from tonight on goes below the limit of, for the planting form."""

    week: list[OutlookNote]
    days: list[OutlookDay]
    cold: list[ColdCropOut]


class PlantToday(PlantLook):
    id: int
    name: str
    variety: str | None
    stage: Stage
    profile_id: int = Field(validation_alias="care_profile_id")
    water_interval_days: float = on_profile("water_interval_days")
    min_temp_f: int = on_profile("min_temp_f")
    max_temp_f: int = on_profile("max_temp_f")
    max_wind_mph: int = on_profile("max_wind_mph")
    expected: str | None = None
    expected_footing: Footing | None = None
    # The harvest there is to take today, as `harvest_now` decides it.
    harvest_now: Harvest | None = None

    @computed_field
    def scientific_name(self) -> str | None:
        entry = catalogue_entry(self.catalogue_key) if self.catalogue_key else None
        return entry and entry.scientific_name

    @computed_field
    def sources(self) -> list[str]:
        growth = growth_of(self.catalogue_key)
        return growth.sources if growth else []

    @computed_field
    def harvest(self) -> Harvest | None:
        return harvest_of(self.category, self.catalogue_key)

    @computed_field
    def harvest_ends(self) -> bool:
        return ends_with_harvest(self.category, self.catalogue_key)

    @computed_field
    def harvest_months(self) -> list[int] | None:
        growth = growth_of(self.catalogue_key)
        return growth.harvest_months if growth else None

    @computed_field
    def propagation(self) -> Propagation | None:
        return propagation_of(self.catalogue_key)


class PotToday(Out):
    id: int
    x: int
    y: int
    w: int
    h: int
    size: PotSize
    sheltered: bool
    rest_reason: str | None = None
    next_water_on: date | None = None
    # The garden day of its first live plant: a watering logged before it is refused.
    planted_on: date | None = None
    last_fed_on: date | None = None
    plants: list[PlantToday]


class AreaToday(Out):
    id: int
    name: str
    width_ft: int
    depth_ft: int
    sun: Sun
    rain_reaches: bool
    kind: AreaKind
    room: Room | None
    pots: list[PotToday]


class QuestOut(Out):
    id: int
    kind: QuestKind
    pot_id: int
    plant_id: int
    title: str
    reason: str
    reward_coins: int
    status: QuestStatus
    # Paid once already: a quest an undo opened again pays nothing for a second answer.
    paid: bool
    check_back: bool
    cause: Limit | None
    forecast: str | None


class TodayOut(Out):
    garden: GardenToday
    day: date
    headline: str | None
    weather: WeatherToday | None
    tonight_low_f: float | None
    areas: list[AreaToday]
    quests: list[QuestOut]


def calendar_day(value: object) -> object:
    if type(value) is date:
        return value
    if not (isinstance(value, str) and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value)):
        raise ValueError("A day is written YYYY-MM-DD.")
    return value


WateringDay = Annotated[date, BeforeValidator(calendar_day)]


class WaterIn(BaseModel):
    answer: Literal["watered", "soil_wet"]
    note: Note | None = None
    on: WateringDay | None = None

    @model_validator(mode="after")
    def wet_today(self) -> Self:
        if self.on is not None and self.answer == "soil_wet":
            raise ValueError("Soil still wet is logged for today only.")
        return self


class WaterAllIn(BaseModel):
    """The water quests the gardener saw on the card, so a pot that came due since is not logged as watered."""

    quest_ids: Annotated[list[RowId], Field(min_length=1, max_length=200)]
    on: WateringDay | None = None


class CompleteIn(BaseModel):
    answer: Literal["done", "looks_good", "something_off", "better", "same", "worse"]
    note: Note | None = None


class UndoIn(BaseModel):
    log_ids: Annotated[list[RowId], Field(min_length=1, max_length=200)]


class UndoOut(BaseModel):
    log_ids: list[int]
    message: str


class FedIn(BaseModel):
    on: WateringDay | None = None


class FedOut(BaseModel):
    log_id: int
    can_undo: bool
    message: str


class NoteIn(BaseModel):
    note: Annotated[Note, StringConstraints(strip_whitespace=True, min_length=1)]


class NotedOut(BaseModel):
    log_id: int


class Paid(Progress):
    coins_earned: int
    coins: int
    xp_earned: int
    message: str

    @computed_field
    def leveled_up(self) -> bool:
        return level_progress(self.xp - self.xp_earned)[0] < self.level

    @computed_field
    def unlocked(self) -> list[str]:
        return unlocked_between(level_progress(self.xp - self.xp_earned)[0], self.level)


class ActionOut(Paid):
    log_id: int
    can_undo: bool


class AnsweredOut(BaseModel):
    quest_id: int
    pot_id: int
    result: ActionOut


class AnswerAllOut(Paid):
    answered: list[AnsweredOut]


class PotPhotoOut(BaseModel):
    log_id: int
    photo_url: str


# `countable` is a pick of fruit, whose `count` can be said or corrected.
class HistoryEntry(Out):
    id: int
    action: LogAction
    note: str | None
    count: int | None
    countable: bool
    photo_url: str | None
    plant_name: str | None
    created_at: datetime
    can_undo: bool


class GrewOut(BaseModel):
    plant_id: int
    name: str
    stage: Stage


# `count` is the season's harvests, and `picked` the fruit counted in them, or None where none was.
class PickedTally(BaseModel):
    plant_id: int
    name: str
    count: int
    picked: int | None


class WrapUpOut(BaseModel):
    day: date
    show: bool
    answered: int
    coins_earned: int
    xp_earned: int
    grew: list[GrewOut]
    picked: list[PickedTally]
    tomorrow: str | None
