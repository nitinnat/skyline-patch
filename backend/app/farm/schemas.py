from datetime import datetime

from pydantic import BaseModel, Field

from app.interior.catalogue import Spot
from app.interior.grids import InteriorKey

from app.garden.schemas import Out, PlantLook, Progress
from app.models import AreaKind, LogAction, Outfit, PotSize, QuestKind, Stage
from app.season import Season


class YardOut(BaseModel):
    area_id: int
    name: str
    kind: AreaKind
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


class FarmPlant(PlantLook):
    id: int
    name: str
    stage: Stage


class LastCare(Out):
    action: LogAction
    created_at: datetime


class FarmPot(BaseModel):
    id: int
    tile_x: int
    tile_y: int
    w: int
    h: int
    tiles: list[tuple[int, int]]
    size: PotSize
    sheltered: bool
    plants: list[FarmPlant]
    last_care: LastCare | None
    open_quests: list[str]
    open_quest_kinds: list[QuestKind]
    new_milestone: bool


class ItemOut(Out):
    key: str
    name: str
    price: int
    level: int
    walkable: bool
    w: int
    h: int
    season: Season | None


class UpgradeOut(Out):
    key: str
    name: str
    level: int
    price: int


class DecorationOut(Out):
    id: int
    item_key: str
    x: int | None
    y: int | None


class PieceOut(Out):
    key: str
    name: str
    price: int
    level: int
    spot: Spot
    w: int
    h: int


class FurnitureOut(Out):
    id: int
    item_key: str
    interior: InteriorKey | None
    x: int | None
    y: int | None
    turn: int


class Tiles(BaseModel):
    x: int
    y: int
    w: int
    h: int


class LandOut(BaseModel):
    key: str
    name: str
    blurb: str
    price: int
    level: int
    owned: bool
    rect: Tiles
    wild: Tiles
    gap: Tiles | None
    stake: tuple[int, int] | None
    features: list[tuple[int, int, str]]


class FarmOut(Progress):
    coins: int
    outfit: Outfit
    beard: bool
    layout: LayoutOut
    pots: list[FarmPot]
    catalogue: list[ItemOut]
    decorations: list[DecorationOut]
    home_level: int
    home: list[UpgradeOut]
    land: list[LandOut]
    pieces: list[PieceOut]
    furniture: list[FurnitureOut]


class BuyIn(BaseModel):
    item_key: str


class BuyOut(BaseModel):
    coins: int
    decoration: DecorationOut


class BuyPieceOut(BaseModel):
    coins: int
    furniture: FurnitureOut


class PlacePieceIn(BaseModel):
    interior: InteriorKey
    x: int
    y: int
    turn: int = Field(ge=0, le=3)


class UpgradeIn(BaseModel):
    key: str


class UpgradeHomeOut(BaseModel):
    coins: int
    home_level: int


class PlaceIn(BaseModel):
    x: int
    y: int


class LandBought(BaseModel):
    coins: int
    key: str


class SightingOut(Out):
    kind: str
    first_seen_at: datetime
