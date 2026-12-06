from datetime import date
from typing import Literal

from pydantic import BaseModel

from app.journal.tips import Symptom
from app.models import Stage

Outcome = Literal["better", "same", "worse"]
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


class CareThread(BaseModel):
    noticed_on: date
    symptom: Symptom
    tip: str
    check_back_on: date
    outcome: Outcome | None = None
    outcome_on: date | None = None


class SymptomIn(BaseModel):
    symptom: Symptom


class SymptomOut(CareThread):
    log_id: int


class JournalOut(BaseModel):
    plant: JournalPlant
    photos: list[JournalPhoto]
    milestones: list[Milestone]
    totals: CareTotals
    threads: list[CareThread]
