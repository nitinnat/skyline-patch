from pydantic import BaseModel


class HiveOut(BaseModel):
    honey: float
    holds: int
    jars: int
    blooms: int
    daily: float
    flying_today: bool
    flight_f: int
    source: str


class CollectedOut(HiveOut):
    taken: int
