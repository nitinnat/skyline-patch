from datetime import date
from typing import Annotated, Self

from pydantic import BaseModel, Field, model_validator

from app.catalogue.schemas import Light
from app.garden.schemas import Variety
from app.greenhouse.catalogue import TRAY_CELLS
from app.greenhouse.timing import Phase
from app.ids import RowId
from app.models import Category


class SowIn(BaseModel):
    """Seeds from the catalogue, or from a packet in the seed tin, named by its saved-seed log."""

    catalogue_key: str | None = None
    packet: RowId | None = None
    variety: Variety | None = None
    cells: Annotated[int, Field(ge=1, le=TRAY_CELLS)]
    sown_on: date | None = None

    @model_validator(mode="after")
    def one_seed(self) -> Self:
        if (self.catalogue_key is None) == (self.packet is None):
            raise ValueError("Give a catalogue key or a packet from the seed tin.")
        return self


class PotUpIn(BaseModel):
    pot_id: RowId


class PlantOutIn(BaseModel):
    decoration_id: RowId
    x: int = Field(ge=0)
    y: int = Field(ge=0)
    w: int = Field(default=1, ge=1, le=16)
    h: int = Field(default=1, ge=1, le=16)


class BuiltOut(BaseModel):
    coins: int


class TrayOut(BaseModel):
    id: int
    slot: int


class SownOut(BaseModel):
    plant_id: int
    first_cell: int


class PottedUpOut(BaseModel):
    plant_id: int
    pot_id: int


class PlantedOutOut(BaseModel):
    """`left` seedlings stay in the tray when the squares took fewer than were sown."""

    plant_id: int
    planted: int
    left: int


class SpacingOut(BaseModel):
    per_square: int
    span: int


class SowingOut(BaseModel):
    """`spacing` is how the seedlings go into a vegetable bed's squares, and none where they are not a bed crop."""

    plant_id: int
    name: str
    variety: str | None
    category: Category
    first_cell: int
    cells: int
    sown_on: date
    sprouted_on: date | None
    light: Light | None
    spread_in: float | None
    spacing: SpacingOut | None
    sprouts_on: date | None
    ready_on: date | None
    phase: Phase
    growth: float


class TrayView(BaseModel):
    id: int
    slot: int
    sowings: list[SowingOut]


class GreenhouseOut(BaseModel):
    key: str
    name: str
    level: int
    price: int
    cells: int
    columns: int
    benches: int
    trays: list[TrayView]
