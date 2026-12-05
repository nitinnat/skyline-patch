from datetime import date, datetime
from typing import Literal

from pydantic import AliasPath, BaseModel, Field

from app.garden.schemas import Out, PlantLook
from app.models import AreaKind, LogAction, PotSize, QuestKind, QuestStatus, Stage, Sun


class GardenToday(Out):
    name: str
    coins: int


class WeatherToday(Out):
    temp_min_f: float
    temp_max_f: float
    precip_in: float
    wind_gust_mph: float


class PlantToday(PlantLook):
    id: int
    name: str
    variety: str | None
    stage: Stage
    profile_id: int = Field(validation_alias="care_profile_id")
    needs_review: bool = Field(validation_alias=AliasPath("care_profile", "needs_review"))


class PotToday(Out):
    id: int
    x: int
    y: int
    w: int
    h: int
    size: PotSize
    sheltered: bool
    rest_reason: str | None = None
    plants: list[PlantToday]


class AreaToday(Out):
    id: int
    name: str
    width_ft: int
    depth_ft: int
    sun: Sun
    rain_reaches: bool
    kind: AreaKind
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


class TodayOut(Out):
    garden: GardenToday
    day: date
    headline: str | None
    weather: WeatherToday | None
    areas: list[AreaToday]
    quests: list[QuestOut]


class WaterIn(BaseModel):
    answer: Literal["watered", "soil_wet"]
    note: str | None = None


class CompleteIn(BaseModel):
    answer: Literal["done", "looks_good", "something_off"]
    note: str | None = None


class ActionOut(BaseModel):
    log_id: int
    coins_earned: int
    coins: int
    message: str


class PhotoOut(BaseModel):
    photo_url: str


class PotPhotoOut(PhotoOut):
    log_id: int


class HistoryEntry(Out):
    id: int
    action: LogAction
    note: str | None
    photo_url: str | None
    plant_name: str | None
    created_at: datetime
