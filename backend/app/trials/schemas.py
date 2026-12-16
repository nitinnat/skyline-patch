from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

from app.catalogue.schemas import Form, Look
from app.models import Category, Limit, Stage
from app.trials.verdict import Verdict


class TrialStressOut(BaseModel):
    on: date
    limit: Limit
    figure: float
    bound: int


class TrialPlantingOut(BaseModel):
    """`stage` is None until the trial is up. `grown_days` of its `days` since it went in grew in full. `stress` is
    every stored day since it went in past one of its limits, oldest first, and `stressed` today's first."""

    id: int
    catalogue_key: str
    name: str
    category: Category
    model: str | None
    form: Form
    look: Look
    x: int
    y: int
    w: int
    h: int
    count: int
    sown_on: date | None
    planted_out_on: date | None
    up_on: date
    stage: Stage | None
    days: int
    grown_days: int
    expected: str | None
    stress: list[TrialStressOut]
    stressed: Limit | None
    verdict: Verdict | None
    reasons: list[str]


class TrialRecordOut(BaseModel):
    """A trial he ended, kept as the farm's. `look` is None for a plant since gone from the catalogue."""

    id: int
    catalogue_key: str
    name: str
    model: str | None
    form: Form | None
    look: Look | None
    count: int
    sown_on: date | None
    planted_out_on: date | None
    ended_on: date
    verdict: Verdict
    reasons: list[str]


class TrialOut(BaseModel):
    plantings: list[TrialPlantingOut]


class TrialPlantingIn(BaseModel):
    catalogue_key: str = Field(max_length=80)
    x: int = Field(ge=0)
    y: int = Field(ge=0)
    w: int = Field(default=1, ge=1, le=16)
    h: int = Field(default=1, ge=1, le=16)
    start: Literal["sow", "plant_out"]
