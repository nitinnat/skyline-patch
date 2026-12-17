from datetime import date
from uuid import UUID, uuid4

from pydantic import BaseModel, Field


class AnimalOut(BaseModel):
    key: str
    name: str
    price: int
    level: int
    cap: int
    home: int
    plenty: str
    owned: int


class MouseNight(BaseModel):
    night: date
    mouse: bool
    caught: bool


class MouseWatchOut(BaseModel):
    cats: int
    catch: float
    nights: list[MouseNight]
    caught: int
    # Whether a mouse comes by the shed this evening; whether it is caught is only known in the morning.
    tonight: bool


class AnimalsOut(BaseModel):
    animals: list[AnimalOut]
    mice: MouseWatchOut


class AdoptIn(BaseModel):
    species: str = Field(max_length=40)
    request_id: UUID = Field(default_factory=uuid4)
