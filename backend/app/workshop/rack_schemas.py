from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.ids import RowId
from app.workshop.schemas import BunchOut

PieceKind = Literal["wreath", "bunch"]


class HangIn(BaseModel):
    bunch_id: RowId


class MakeIn(BaseModel):
    kind: PieceKind
    drying_ids: list[RowId] = Field(min_length=1, max_length=3)

    @model_validator(mode="after")
    def sized(self) -> "MakeIn":
        if len(set(self.drying_ids)) != (3 if self.kind == "wreath" else 1):
            raise ValueError("A wreath takes three dried bunches and a hanging bunch one.")
        return self


class DryingOut(BaseModel):
    id: int
    bunch: BunchOut
    hung_on: date
    ready_on: date
    days_left: int
    ready: bool


class DriedPieceOut(BaseModel):
    id: int
    kind: PieceKind
    season: str
    made_on: date
    flowers: list[str]


class RackOut(BaseModel):
    """`dries` are the bunches in the basket that dry well hung, `wreath` this season's wreath on the cottage door."""

    dries: list[int]
    dryings: list[DryingOut]
    pieces: list[DriedPieceOut]
    wreath: DriedPieceOut | None
    season: str
    dry_days: int
    source: str
