from datetime import datetime

from pydantic import AliasPath, BaseModel, Field

from app.garden.schemas import Out
from app.models import Category, LogAction, PotSize, Stage


class YardOut(BaseModel):
    area_id: int
    x: int
    y: int
    w: int
    h: int


class BuildingOut(BaseModel):
    x: int
    y: int
    w: int
    h: int
    door: tuple[int, int]


class LayoutOut(BaseModel):
    width: int
    height: int
    rows: list[str]
    yards: list[YardOut]
    cottage: BuildingOut
    shop: BuildingOut
    shed: BuildingOut
    spawn: tuple[int, int]


class FarmPlant(Out):
    id: int
    name: str
    stage: Stage
    category: Category = Field(validation_alias=AliasPath("care_profile", "category"))


class LastCare(Out):
    action: LogAction
    created_at: datetime


class FarmPot(BaseModel):
    id: int
    tile_x: int
    tile_y: int
    size: PotSize
    sheltered: bool
    plants: list[FarmPlant]
    last_care: LastCare | None
    open_quests: list[str]


class ItemOut(Out):
    key: str
    name: str
    price: int
    sprite: str
    walkable: bool


class DecorationOut(Out):
    id: int
    item_key: str
    x: int | None
    y: int | None


class FarmOut(BaseModel):
    coins: int
    layout: LayoutOut
    pots: list[FarmPot]
    catalogue: list[ItemOut]
    decorations: list[DecorationOut]


class BuyIn(BaseModel):
    item_key: str


class BuyOut(BaseModel):
    coins: int
    decoration: DecorationOut


class PlaceIn(BaseModel):
    x: int
    y: int
