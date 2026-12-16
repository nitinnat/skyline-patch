from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

from app.garden.schemas import Out
from app.restoration.forms import NativeForm
from app.restoration.shrubs import AutumnColour, ShrubForm
from app.restoration.trail import MAX_TILES

Future = Literal["meadow", "pond", "woodland"]


class FutureIn(BaseModel):
    future: Future | None


class TrailIn(BaseModel):
    tiles: list[tuple[int, int]] = Field(max_length=MAX_TILES)


class PlotFutureOut(Out):
    plot_key: str
    future: Future | None
    sown_on: date | None


class RegionOut(BaseModel):
    key: str
    name: str
    sow: list[int]
    summary: str
    source: str


class NativeOut(BaseModel):
    symbol: str
    name: str
    latin: str
    bloom: list[int]
    colours: list[str]
    source: str
    form: NativeForm


class ShrubOut(BaseModel):
    symbol: str
    name: str
    latin: str
    bloom: list[int]
    colours: list[str]
    fruit: list[int]
    fruit_colour: str
    autumn: AutumnColour | None
    evergreen: bool
    sources: list[str]
    form: ShrubForm


class RestorationOut(BaseModel):
    region: RegionOut | None
    natives: list[NativeOut]
    pond_edge: list[NativeOut]
    shrubs: list[ShrubOut]
    sow_now: bool
    plots: list[PlotFutureOut]
