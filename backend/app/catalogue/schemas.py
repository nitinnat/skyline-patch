from enum import StrEnum
from typing import Annotated, Self

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.models import Category
from app.profiles.data import MaxTempF, MaxWindMph, MinTempF, WaterIntervalDays


class Light(StrEnum):
    full_sun = "full_sun"
    part_sun = "part_sun"
    shade = "shade"


class Form(StrEnum):
    bushy_herb = "bushy_herb"
    upright_shrub = "upright_shrub"
    staked_vine = "staked_vine"
    low_fruiting_bush = "low_fruiting_bush"
    flower_clump = "flower_clump"
    flower_spike = "flower_spike"
    rosette_succulent = "rosette_succulent"
    column_cactus = "column_cactus"
    fern = "fern"
    grass_tuft = "grass_tuft"
    trailing_vine = "trailing_vine"
    climber = "climber"
    small_tree = "small_tree"
    broadleaf_tropical = "broadleaf_tropical"
    bulb = "bulb"
    palm = "palm"


class Leaf(StrEnum):
    round = "round"
    oval = "oval"
    lance = "lance"
    needle = "needle"
    compound = "compound"
    lobed = "lobed"
    heart = "heart"
    strap = "strap"
    succulent = "succulent"
    frond = "frond"
    split = "split"


class FlowerShape(StrEnum):
    none = "none"
    star = "star"
    cup = "cup"
    daisy = "daisy"
    trumpet = "trumpet"
    spike = "spike"
    cluster = "cluster"
    rose = "rose"
    pom = "pom"


class FruitShape(StrEnum):
    none = "none"
    round = "round"
    oval = "oval"
    long = "long"
    pod = "pod"
    berry = "berry"
    citrus = "citrus"


ModelId = StrEnum(
    "ModelId",
    [
        (model, model)
        for model in (
            "tomato chilli capsicum brinjal okra beans cucumber strawberry lemon curry_leaf tulsi basil mint coriander "
            "spinach fenugreek rosemary thyme oregano lemongrass aloe jade snake_plant money_plant monstera "
            "spider_plant peace_lily zz_plant areca_palm hibiscus jasmine rose marigold petunia geranium bougainvillea "
            "lavender chrysanthemum periwinkle adenium"
        ).split()
    ],
)

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
Key = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")]
Colour = Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}$")]
Multiplier = Annotated[float, Field(ge=0.1, le=3)]
Inches = Annotated[float, Field(gt=0, le=240)]


class Look(BaseModel):
    model_config = ConfigDict(extra="forbid")

    leaf: Leaf
    leaf_color: Colour
    leaf_size: Multiplier
    height_in: Inches
    spread_in: Inches
    density: Annotated[float, Field(ge=0, le=1)]
    flower_shape: FlowerShape
    flower_color: Colour | None = None
    fruit_shape: FruitShape
    fruit_color: Colour | None = None
    fruit_unripe_color: Colour | None = None
    fruit_size: Multiplier | None = None
    fruit_length_in: Inches | None = None

    @model_validator(mode="after")
    def colours_follow_shapes(self) -> Self:
        if (self.flower_shape is FlowerShape.none) != (self.flower_color is None):
            raise ValueError("flower_color is given exactly when flower_shape is not none")
        if (self.fruit_shape is FruitShape.none) != (self.fruit_color is None):
            raise ValueError("fruit_color is given exactly when fruit_shape is not none")
        if self.fruit_shape is FruitShape.none and (self.fruit_unripe_color or self.fruit_size or self.fruit_length_in):
            raise ValueError("a plant without fruit has no fruit_unripe_color, fruit_size or fruit_length_in")
        return self


class WholePlant(StrEnum):
    lifted = "lifted"
    cut = "cut"


class Life(StrEnum):
    annual = "annual"
    biennial = "biennial"
    perennial = "perennial"


def ordered(days: tuple[int, int]) -> tuple[int, int]:
    if days[0] > days[1]:
        raise ValueError("a day range runs from low to high")
    return days


DayCount = Annotated[int, Field(ge=0, le=7300)]
Days = Annotated[tuple[DayCount, DayCount], AfterValidator(ordered)]
Months = Annotated[list[Annotated[int, Field(ge=1, le=12)]], Field(min_length=1, max_length=12)]
Sources = Annotated[list[Annotated[str, StringConstraints(pattern=r"^https?://\S+$")]], Field(min_length=1)]


class Growth(BaseModel):
    """Day counts run from sowing, or from planting the set, slip or cutting. Months are the northern hemisphere's,
    in season order, and only for perennials that crop year after year. `whole_plant` is set where a source
    says the harvest takes the whole plant: lifted from the soil, as roots, bulbs, tubers and rhizomes are, or cut at
    its base, as heading crops are."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    life: Life
    germinate_days: Days | None = None
    transplant_days: Days | None = None
    flower_days: Days | None = None
    harvest_days: Days | None = None
    harvest_window_days: Days | None = None
    flower_months: Months | None = None
    harvest_months: Months | None = None
    whole_plant: WholePlant | None = None
    sources: Sources
    note: Annotated[str, Field(max_length=160)] | None = None


class Deciduous(BaseModel):
    """Set where a source says the plant drops its leaves for winter."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    sources: Sources


class Entry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: Key
    name: Text
    scientific_name: Text
    aliases: list[Text] = []
    category: Category
    water_interval_days: WaterIntervalDays
    min_temp_f: MinTempF
    max_temp_f: MaxTempF
    max_wind_mph: MaxWindMph
    light: Light
    notes: Annotated[str, Field(max_length=200)] = ""
    model: ModelId | None = None
    form: Form
    look: Look
    growth: Growth | None = None
    deciduous: Deciduous | None = None


class CatalogueHit(BaseModel):
    key: str
    name: str
    scientific_name: str
    category: Category
    light: Light
    model: ModelId | None
    form: Form
    look: Look


def look(**fields) -> Look:
    return Look.model_validate({"leaf_size": 1.0, "density": 0.7, "flower_shape": "none", "fruit_shape": "none", **fields})


DEFAULT_LOOKS = {
    Category.leafy_herb: (Form.bushy_herb, look(leaf="oval", leaf_color="#5a9a40", height_in=12, spread_in=12)),
    Category.fruiting: (
        Form.low_fruiting_bush,
        look(leaf="oval", leaf_color="#4f8a3c", height_in=24, spread_in=20, flower_shape="star", flower_color="#f4f0e6",
             fruit_shape="round", fruit_color="#d8322a", fruit_unripe_color="#7fae4a", fruit_size=1.0),
    ),
    Category.flowering: (
        Form.flower_clump,
        look(leaf="lance", leaf_color="#5b8f3e", height_in=14, spread_in=12, flower_shape="daisy", flower_color="#f2a93b"),
    ),
    Category.succulent: (Form.rosette_succulent, look(leaf="succulent", leaf_color="#7fa98a", height_in=6, spread_in=8)),
    Category.shrub: (Form.upright_shrub, look(leaf="lance", leaf_color="#4d7d43", height_in=30, spread_in=20)),
    Category.generic: (Form.bushy_herb, look(leaf="round", leaf_color="#5f9446", height_in=14, spread_in=14)),
}


def default_look(category: Category) -> tuple[Form, Look]:
    return DEFAULT_LOOKS[category]
