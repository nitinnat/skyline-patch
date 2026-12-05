from datetime import date
from typing import Literal

from pydantic import BaseModel

from app.models import Stage

MilestoneKind = Literal["first_watered", "first_flower", "stage", "frost", "waterings_50", "waterings_100", "year"]


class JournalPlant(BaseModel):
    id: int
    pot_id: int
    name: str
    variety: str | None
    species: str
    stage: Stage
    yard: str
    since: date | None


class JournalPhoto(BaseModel):
    id: int
    url: str
    day: date
    stage: Stage


class Milestone(BaseModel):
    kind: MilestoneKind
    day: date
    stage: Stage | None = None


class CareTotals(BaseModel):
    watered: int
    sheltered: int
    photos: int


class JournalOut(BaseModel):
    plant: JournalPlant
    photos: list[JournalPhoto]
    milestones: list[Milestone]
    totals: CareTotals
