from datetime import date

from pydantic import AliasPath, Field

from app.garden.schemas import Out
from app.models import Category, PotSize, QuestKind, QuestStatus, Stage, Sun


class GardenToday(Out):
    name: str
    coins: int


class WeatherToday(Out):
    temp_min_f: float
    temp_max_f: float
    precip_in: float
    wind_gust_mph: float


class PlantToday(Out):
    id: int
    name: str
    variety: str | None
    stage: Stage
    category: Category = Field(validation_alias=AliasPath("care_profile", "category"))
    profile_id: int = Field(validation_alias="care_profile_id")
    needs_review: bool = Field(validation_alias=AliasPath("care_profile", "needs_review"))


class PotToday(Out):
    id: int
    x: int
    y: int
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
