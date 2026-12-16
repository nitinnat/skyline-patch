from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.catalogue.propagation import Method
from app.journal.tips import Symptom
from app.models import FirstKind, Stage

Outcome = Literal["better", "same", "worse"]
MilestoneKind = Literal[
    "first_watered", "first_flower", "first_fruit", "first_harvest", "stage", "frost", "waterings_50", "waterings_100",
    "year",
]
Celebrated = Literal["first_flower", "first_fruit", "first_harvest"]
# How many fruit one pick took. Only fruit is counted, and the count never changes what a pick pays.
Amount = Annotated[int, Field(strict=True, ge=1, le=999)]


class FirstSeenIn(BaseModel):
    kind: FirstKind
    year: Annotated[int, Field(ge=2000, le=2999)]


class JournalPlant(BaseModel):
    id: int
    pot_id: int
    name: str
    variety: str | None
    species: str
    stage: Stage
    yard: str
    since: date | None


class Kin(BaseModel):
    plant_id: int
    name: str
    method: Method
    on: date
    growing: bool


class JournalPhoto(BaseModel):
    id: int
    url: str
    day: date
    stage: Stage


class Milestone(BaseModel):
    kind: MilestoneKind
    day: date
    stage: Stage | None = None
    log_id: int | None = Field(default=None, exclude=True)


# `harvests` is how many harvests were logged, and `picked` the fruit counted in them, or None where none was.
class CareTotals(BaseModel):
    watered: int
    sheltered: int
    photos: int
    harvests: int
    picked: int | None
    fed: int


class CareThread(BaseModel):
    noticed_on: date
    symptom: Symptom
    tip: str
    check_back_on: date
    outcome: Outcome | None = None
    outcome_on: date | None = None
    # A photo of the plant from the day the thread began, to look back on when the game checks back.
    photo: JournalPhoto | None = None


class SymptomIn(BaseModel):
    symptom: Symptom


class SymptomOut(CareThread):
    log_id: int


class PickIn(BaseModel):
    """`lot` harvests all that is left of the plant or planting, which ends it."""

    lot: bool = False
    count: Amount | None = None


class AmountIn(BaseModel):
    count: Amount | None


class PickedOut(BaseModel):
    log_id: int
    harvests: int
    picked: int | None
    milestone: Celebrated | None
    finished: bool
    message: str


class JournalOut(BaseModel):
    plant: JournalPlant
    photos: list[JournalPhoto]
    milestones: list[Milestone]
    totals: CareTotals
    threads: list[CareThread]
    waterings: list[date]
    parent: Kin | None
    children: list[Kin]
