from datetime import date
from typing import Literal

from pydantic import BaseModel

from app.garden.schemas import Out
from app.restoration.forms import NativeForm

Future = Literal["meadow"]


class FutureIn(BaseModel):
    future: Future | None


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


class RestorationOut(BaseModel):
    region: RegionOut | None
    natives: list[NativeOut]
    sow_now: bool
    plots: list[PlotFutureOut]
