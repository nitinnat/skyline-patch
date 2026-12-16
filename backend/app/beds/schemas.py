from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

from app.catalogue.schemas import Form, Look
from app.garden.schemas import Out
from app.models import Category, Stage, Sun
from app.trials.schemas import TrialOut


class PlantingOut(Out):
    plant_id: int
    x: int
    y: int
    w: int
    h: int
    count: int
    sown_on: date | None
    planted_out_on: date | None


class BedOut(BaseModel):
    """`w` and `h` are the bed's size in its unturned frame, and `max_w` and `max_h` the size bought. A trial bed has
    its `trial`, and no `plantings`."""

    decoration_id: int
    pot_id: int
    area_id: int
    name: str
    sun: Sun
    w: int
    h: int
    max_w: int
    max_h: int
    plantings: list[PlantingOut]
    trial: TrialOut | None = None


class CropOut(BaseModel):
    key: str
    name: str
    category: Category
    model: str | None
    form: Form
    look: Look
    per_square: int
    span: int
    min_temp_f: int
    family: str | None


class PlantingIn(BaseModel):
    catalogue_key: str
    x: int = Field(ge=0)
    y: int = Field(ge=0)
    w: int = Field(default=1, ge=1, le=16)
    h: int = Field(default=1, ge=1, le=16)
    start: Literal["sow", "plant_out"]
    on: date
    stage: Stage = Stage.seedling
