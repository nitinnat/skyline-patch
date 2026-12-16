from pydantic import BaseModel


class CoopOut(BaseModel):
    eggs: float
    holds: int
    collected: int
    hens: int
    daylight: float
    daily: float
    steady_hours: int
    source: str


class EggsCollectedOut(CoopOut):
    taken: int
