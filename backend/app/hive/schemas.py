from datetime import date

from pydantic import BaseModel

from app.hive.varieties import Variety


class VarietyOut(BaseModel):
    key: Variety
    name: str
    note: str
    source: str


class HiveOut(BaseModel):
    honey: float
    holds: int
    jars: int
    blooms: int
    daily: float
    flying_today: bool
    flight_f: int
    source: str
    blend: dict[Variety, float]
    variety: VarietyOut


class CollectedOut(HiveOut):
    taken: int
    taken_variety: VarietyOut | None


class HoneyLine(BaseModel):
    variety: VarietyOut
    count: int
    first_collected: date
    last_collected: date
