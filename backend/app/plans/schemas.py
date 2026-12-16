from datetime import date

from pydantic import BaseModel, Field

from app.garden.schemas import Out
from app.ids import RowId


class PlanItemIn(BaseModel):
    decoration_id: RowId
    catalogue_key: str = Field(max_length=60)
    x: int = Field(ge=0, le=15)
    y: int = Field(ge=0, le=15)
    w: int = Field(default=1, ge=1, le=16)
    h: int = Field(default=1, ge=1, le=16)


class PlanItemOut(Out):
    id: int
    season: str
    decoration_id: int
    catalogue_key: str
    x: int
    y: int
    w: int
    h: int
    count: int


class SeasonOut(BaseModel):
    key: str
    starts: date


class PlansOut(BaseModel):
    """`seasons` are the ones open to plan, the current season first."""

    seasons: list[SeasonOut]
    items: list[PlanItemOut]
