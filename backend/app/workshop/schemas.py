from datetime import date
from typing import Literal

from pydantic import BaseModel

from app.garden.schemas import Out, PlantLook
from app.ids import RowId

SourceKind = Literal["pot", "plot"]


class GatherIn(BaseModel):
    source_kind: SourceKind
    source_id: RowId


class PressIn(BaseModel):
    bunch_id: RowId


class SourceOut(Out):
    kind: SourceKind
    id: int
    name: str
    plot_key: str | None
    plant: PlantLook | None
    gathered: bool


class BunchOut(Out):
    """`plant` is the plant it was gathered from, for its pressed picture; none for a meadow's wildflowers."""

    id: int
    name: str
    gathered_on: date
    plant: PlantLook | None


class PressingOut(Out):
    id: int
    bunch: BunchOut
    started_on: date
    ready_on: date
    days_left: int
    ready: bool


class WorkshopOut(BaseModel):
    sources: list[SourceOut]
    basket: list[BunchOut]
    pressings: list[PressingOut]
    press_days: int
    source: str


class CandleOut(BaseModel):
    """`decoration_id` is the farm piece it became once set out, in the shed or placed."""

    id: int
    poured_on: date
    ready_on: date
    ready: bool
    decoration_id: int | None


class CandlesOut(BaseModel):
    jars: int
    wax_oz: float
    candle_oz: int
    wax_per_pound: float
    candles: list[CandleOut]
    source: str
