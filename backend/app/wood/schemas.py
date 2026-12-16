from typing import Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, Field

from app.farm.schemas import DecorationOut, WoodOut


class WoodGathered(WoodOut):
    gathered: int


class MakeIn(BaseModel):
    """One making: sent again with the same `request_id`, it is answered with the piece it made the first time."""

    key: Literal["willow_obelisk", "bean_tepee", "rustic_bench"]
    request_id: UUID = Field(default_factory=uuid4)


class MadeOut(BaseModel):
    decoration: DecorationOut
    wood: WoodOut
