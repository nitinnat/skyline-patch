from typing import Annotated, Any, Literal, Self

from pydantic import (
    AfterValidator,
    AliasPath,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    computed_field,
    model_validator,
)

from app.catalogue import get as catalogue_entry
from app.catalogue.service import ShownForm, ShownLight, ShownLook, ShownModel, ShownNotes
from app.ids import RowId
from app.journal.schemas import Celebrated
from app.models import AreaKind, Category, Outfit, PotSize, Room, Stage, Sun
from app.profiles.data import MaxTempF, MaxWindMph, MinTempF, WaterIntervalDays
from app.quests.economy import level_progress
from app.weather.client import KnownTimezone as Timezone


ROOM_RULE = "An indoor area names its cottage room, and only an indoor area does."


def in_its_room(kind: AreaKind, room: Room | None) -> bool:
    return (kind is AreaKind.indoor) == (room is not None)


def two_decimals(value: float) -> float:
    return round(value, 2)


Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Variety = Annotated[str, StringConstraints(max_length=100)]
# Free text a person types: tabs and line breaks, but no other control characters.
Note = Annotated[str, StringConstraints(max_length=1000, pattern=r"^[^\x00-\x08\x0b-\x1f\x7f]*$")]
Latitude = Annotated[float, Field(ge=-90, le=90), AfterValidator(two_decimals)]
Longitude = Annotated[float, Field(ge=-180, le=180), AfterValidator(two_decimals)]
PlaceName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
AreaSide = Annotated[int, Field(ge=1, le=60)]
Cells = Annotated[int, Field(ge=1, le=60)]
# The kinds Setup makes; the greenhouse makes its own area of seed trays when it is built.
SetUpKind = Literal[AreaKind.balcony, AreaKind.bed, AreaKind.indoor]


class Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Progress(Out):
    xp: int

    @computed_field
    def level(self) -> int:
        return level_progress(self.xp)[0]

    @computed_field
    def level_xp(self) -> int:
        return level_progress(self.xp)[1]

    @computed_field
    def next_level_xp(self) -> int:
        return level_progress(self.xp)[2]


class ProfileSummary(Out):
    id: int
    display_name: str
    category: Category
    water_interval_days: float
    min_temp_f: int
    max_temp_f: int
    max_wind_mph: int
    catalogue_key: str | None
    model: ShownModel
    form: ShownForm
    look: ShownLook
    light: ShownLight
    notes: ShownNotes
    estimated: bool = Field(validation_alias="needs_review")


def on_profile(field: str):
    return Field(validation_alias=AliasPath("care_profile", field))


class PlantLook(Out):
    category: Category = on_profile("category")
    catalogue_key: str | None = on_profile("catalogue_key")
    model: ShownModel = on_profile("model")
    form: ShownForm = on_profile("form")
    look: ShownLook = on_profile("look")
    light: ShownLight = on_profile("light")
    notes: ShownNotes = on_profile("notes")
    estimated: bool = on_profile("needs_review")

    @computed_field
    def deciduous(self) -> bool:
        entry = catalogue_entry(self.catalogue_key) if self.catalogue_key else None
        return entry is not None and entry.deciduous is not None


class ProfileOut(ProfileSummary):
    species_key: str
    details: dict[str, Any]


class PlantOut(Out):
    id: int
    pot_id: int
    name: str
    variety: str | None
    stage: Stage
    profile: ProfileSummary = Field(validation_alias="care_profile")


class PlantChanged(PlantOut):
    milestone: Celebrated | None = None


class PotOut(Out):
    id: int
    area_id: int
    x: int
    y: int
    w: int
    h: int
    size: PotSize
    sheltered: bool
    plants: list[PlantOut]


class AreaOut(Out):
    id: int
    name: str
    width_ft: int
    depth_ft: int
    sun: Sun
    rain_reaches: bool
    kind: AreaKind
    room: Room | None
    pots: list[PotOut]


class GardenOut(Progress):
    id: int
    name: str
    latitude: float
    longitude: float
    timezone: str
    place_name: str | None
    coins: int
    outfit: Outfit
    beard: bool
    season_seen: str | None
    areas: list[AreaOut]


class GardenCreate(BaseModel):
    name: Name
    latitude: Latitude
    longitude: Longitude
    timezone: Timezone
    place_name: PlaceName | None = None


class AreaCreate(BaseModel):
    name: Name
    width_ft: AreaSide
    depth_ft: AreaSide
    sun: Sun
    rain_reaches: bool
    kind: SetUpKind = AreaKind.balcony
    room: Room | None = None

    @model_validator(mode="after")
    def room_when_indoor(self) -> Self:
        if not in_its_room(self.kind, self.room):
            raise ValueError(ROOM_RULE)
        return self


class PlantingItem(BaseModel):
    catalogue_key: str
    stage: Stage
    size: PotSize
    w: Cells = 1
    h: Cells = 1
    count: Annotated[int, Field(ge=1, le=100)]


class PlantingsCreate(BaseModel):
    items: Annotated[list[PlantingItem], Field(min_length=1, max_length=50)]


class PlantCreate(BaseModel):
    name: Name | None = None
    catalogue_key: str | None = None
    scientific_name: Name | None = None
    common_name: Name | None = None
    inat_id: int | None = None
    from_log: RowId | None = None
    variety: Variety | None = None
    stage: Stage

    @model_validator(mode="after")
    def one_plant(self) -> Self:
        if [self.name, self.catalogue_key, self.scientific_name, self.from_log].count(None) != 3:
            raise ValueError("Give one of a name, a catalogue key, a scientific name or a logged propagation.")
        return self


class PotCreate(BaseModel):
    x: int
    y: int
    w: Cells = 1
    h: Cells = 1
    size: PotSize
    plant: PlantCreate | None = None


class PotArea(BaseModel):
    area_id: RowId


class Patch(BaseModel):
    """Fields that cannot be null keep their plain type with a None default: an explicit null is a 422,
    and a field left out is absent from `changes()`."""

    def changes(self) -> dict[str, Any]:
        return self.model_dump(exclude_unset=True)


class GardenPatch(Patch):
    name: Name = Field(default=None)
    latitude: Latitude = Field(default=None)
    longitude: Longitude = Field(default=None)
    timezone: Timezone = Field(default=None)
    place_name: PlaceName | None = None
    outfit: Outfit = Field(default=None)
    beard: bool = Field(default=None)


class AreaPatch(Patch):
    name: Name = Field(default=None)
    width_ft: AreaSide = Field(default=None)
    depth_ft: AreaSide = Field(default=None)
    sun: Sun = Field(default=None)
    rain_reaches: bool = Field(default=None)
    kind: SetUpKind = Field(default=None)
    room: Room | None = None


class PotPatch(Patch):
    x: int = Field(default=None)
    y: int = Field(default=None)
    w: Cells = Field(default=None)
    h: Cells = Field(default=None)
    size: PotSize = Field(default=None)
    sheltered: bool = Field(default=None)


class PlantPatch(Patch):
    name: Name = Field(default=None)
    variety: Variety | None = None
    stage: Stage = Field(default=None)


class ProfilePatch(Patch):
    category: Category = Field(default=None)
    water_interval_days: WaterIntervalDays = Field(default=None)
    min_temp_f: MinTempF = Field(default=None)
    max_temp_f: MaxTempF = Field(default=None)
    max_wind_mph: MaxWindMph = Field(default=None)
