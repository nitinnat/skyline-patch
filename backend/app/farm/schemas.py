from datetime import date, datetime
from typing import Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field, StrictBool, computed_field, field_validator

from app.beds.schemas import BedOut
from app.farm.broods import Phase
from app.farm.sketches import Act, VisitorKey
from app.farm.visitors import VISITORS
from app.catalogue import get as catalogue_entry
from app.garden.schemas import Out, PlantCreate, PlantLook, Progress
from app.greenhouse.schemas import GreenhouseOut
from app.ids import RowId
from app.interior.catalogue import Spot as PieceSpot
from app.interior.grids import InteriorKey
from app.journal.lineage import PropagationOut
from app.models import AreaKind, LogAction, Outfit, PotSize, QuestKind, Room, Stage
from app.quests.photos import photo_url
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
    greenhouse: BuildingOut | None
    spawn: tuple[int, int]


class FarmPlant(PlantLook):
    id: int
    name: str
    stage: Stage

    @computed_field
    def scientific_name(self) -> str | None:
        entry = catalogue_entry(self.catalogue_key) if self.catalogue_key else None
        return entry.scientific_name if entry else None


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


class IndoorPot(FarmPot):
    """Its tiles count from the corner of its cottage room."""

    room: Room


class ItemOut(Out):
    key: str
    name: str
    price: int
    level: int
    walkable: bool
    w: int
    h: int
    season: Season | None


class LandmarkOut(ItemOut):
    project: str


class MadeItemOut(ItemOut):
    bundles: int


# The gales whose sticks still lie under the trees, the bundles gathered into the shed and not yet made into a piece,
# and the gust that brings sticks down.
class WoodOut(BaseModel):
    lying: list[date]
    bundles: int
    gale_mph: int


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
    turns: int
    lit: bool


Layer = Literal["ground", "plant", "edge_n", "edge_w"]


class MaterialOut(Out):
    key: str
    name: str
    layer: str
    price: int


class LandscapeTileOut(Out):
    x: int
    y: int
    layer: Layer
    kind: str


class Spot(BaseModel):
    x: int
    y: int
    layer: Layer


# Not every spot of a large farm: two 60x60 areas and all the land have about 9,400 edges. One stroke is one drag,
# and every spot it lays costs coins, so no real stroke comes near this.
MAX_SPOTS = 8192


class LandscapeIn(BaseModel):
    kind: str | None
    spots: list[Spot] = Field(max_length=MAX_SPOTS)


class Landscaped(BaseModel):
    coins: int
    spent: int


class PieceOut(Out):
    key: str
    name: str
    price: int
    level: int
    spot: PieceSpot
    w: int
    h: int
    made: bool


class FurnitureOut(Out):
    id: int
    item_key: str
    interior: InteriorKey | None
    x: int | None
    y: int | None
    turns: int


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
    trail: list[tuple[int, int]]


class FarmOut(Progress):
    coins: int
    outfit: Outfit
    beard: bool
    layout: LayoutOut
    pots: list[FarmPot]
    indoor_pots: list[IndoorPot]
    catalogue: list[ItemOut]
    landmarks: list[LandmarkOut]
    made: list[MadeItemOut]
    wood: WoodOut
    decorations: list[DecorationOut]
    beds: list[BedOut]
    home_level: int
    animals: dict[str, int]
    home: list[UpgradeOut]
    land: list[LandOut]
    landscape: list[LandscapeTileOut]
    landscaping: list[MaterialOut]
    pieces: list[PieceOut]
    furniture: list[FurnitureOut]
    greenhouse: GreenhouseOut
    rooting: list[PropagationOut]
    door_wreath: bool
    hung_bunches: int


class BuyIn(BaseModel):
    """One wish to buy: sent again with the same `request_id`, it is answered with what it bought the first time."""

    item_key: str
    request_id: UUID = Field(default_factory=uuid4)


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
    turns: int = Field(ge=0, le=3)


class UpgradeIn(BaseModel):
    key: str


class UpgradeHomeOut(BaseModel):
    coins: int
    home_level: int


class PlantAtIn(BaseModel):
    x: int = Field(ge=0, le=500)
    y: int = Field(ge=0, le=500)
    size: PotSize
    plant: PlantCreate


class PlaceIn(BaseModel):
    x: int
    y: int
    turns: int = Field(default=0, ge=0, le=3)


class LampIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lit: StrictBool


class LandBought(BaseModel):
    coins: int
    key: str


class SightingOut(Out):
    kind: str
    first_seen_at: datetime | None
    real_count: int
    real_last_seen_on: date | None
    real_photo_path: str | None = Field(exclude=True)

    @computed_field
    @property
    def real_photo_url(self) -> str | None:
        return self.real_photo_path and photo_url(self.real_photo_path)


class BroodOut(Out):
    id: int
    kind: str
    plant_id: int | None
    pot_id: int | None
    laid_on: date
    phase: Phase
    emerged_on: date | None


class LayIn(BaseModel):
    kind: str = Field(max_length=40)
    plant_id: RowId


class CountIn(BaseModel):
    tally: dict[str, int] = Field(max_length=len(VISITORS))

    @field_validator("tally")
    @classmethod
    def visitors_only(cls, tally: dict[str, int]) -> dict[str, int]:
        if any(kind not in VISITORS or not 1 <= met <= 999 for kind, met in tally.items()):
            raise ValueError("Each tally is a known visitor met 1 to 999 times.")
        return tally


class CountOut(Out):
    id: int
    counted_on: date
    seconds: int
    tally: dict[str, int]


class SeasonCount(BaseModel):
    year: int
    counts: int
    days: int
    visitors: int
    kinds: dict[str, int]


class CountsOut(BaseModel):
    season: str
    now: SeasonCount
    before: SeasonCount


class SketchIn(BaseModel):
    visitor_key: VisitorKey
    act: Act


class SketchOut(Out):
    visitor_key: str
    act: str
    seen_at: datetime
    temp_f: float | None
    precip_in: float | None
