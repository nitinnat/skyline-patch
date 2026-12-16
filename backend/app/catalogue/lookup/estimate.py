import gzip
import re
from collections import Counter
from enum import StrEnum
from functools import cache
from itertools import groupby
from pathlib import Path
from typing import Literal

from pydantic import BaseModel

from app.catalogue.schemas import Form, Light, Look, default_look
from app.models import Category
from app.profiles.data import MaxTempF, MaxWindMph, MinTempF, WaterIntervalDays, default_profile

CHECKLIST = Path(__file__).parents[1] / "wcvp.tsv.gz"


class Habit(StrEnum):
    annual = "annual"
    perennial = "perennial"
    subshrub = "subshrub"
    shrub = "shrub"
    tree = "tree"
    climber = "climber"
    epiphyte = "epiphyte"
    geophyte = "geophyte"
    grass = "grass"
    succulent = "succulent"


class Botany(BaseModel):
    family: str
    genus: str
    habit: Habit
    climate: str


class Estimate(BaseModel):
    matched: Literal["species", "genus", "none"]
    category: Category
    water_interval_days: WaterIntervalDays
    min_temp_f: MinTempF
    max_temp_f: MaxTempF
    max_wind_mph: MaxWindMph
    light: Light | None
    form: Form
    look: Look


FERNS = {
    "Aspleniaceae", "Athyriaceae", "Blechnaceae", "Cyatheaceae", "Davalliaceae", "Dennstaedtiaceae", "Dicksoniaceae",
    "Dryopteridaceae", "Lomariopsidaceae", "Nephrolepidaceae", "Osmundaceae", "Polypodiaceae", "Pteridaceae",
    "Thelypteridaceae", "Woodsiaceae", "Onocleaceae",
}
HERB_FAMILIES = {"Lamiaceae", "Apiaceae", "Brassicaceae"}
SHADE_FAMILIES = FERNS | {"Marantaceae", "Gesneriaceae", "Begoniaceae"}
FAMILY_FORMS = {
    **dict.fromkeys(FERNS, Form.fern),
    **dict.fromkeys(("Poaceae", "Cyperaceae", "Juncaceae"), Form.grass_tuft),
    **dict.fromkeys(("Araceae", "Musaceae", "Strelitziaceae", "Zingiberaceae", "Marantaceae", "Cannaceae",
                     "Heliconiaceae"), Form.broadleaf_tropical),
    "Arecaceae": Form.palm,
    "Cactaceae": Form.column_cactus,
    "Commelinaceae": Form.trailing_vine,
    "Orchidaceae": Form.flower_spike,
}
FLOWERS = {
    "Asteraceae": ("daisy", "#f2a93b"),
    "Orchidaceae": ("spike", "#c77dd1"),
    "Rosaceae": ("rose", "#e05a7a"),
    "Malvaceae": ("trumpet", "#e2452f"),
    "Nyctaginaceae": ("cluster", "#d6338a"),
    "Apocynaceae": ("star", "#e86fa8"),
    "Oleaceae": ("star", "#f6f3ea"),
    "Geraniaceae": ("cluster", "#e3405a"),
    "Begoniaceae": ("cup", "#ef6f6c"),
    "Balsaminaceae": ("cup", "#ef5f8a"),
    "Amaryllidaceae": ("trumpet", "#f4f0e6"),
    "Iridaceae": ("cup", "#7d5fc4"),
    "Liliaceae": ("trumpet", "#f08a3c"),
    "Gesneriaceae": ("cup", "#9a5fc4"),
    "Verbenaceae": ("cluster", "#f2843b"),
    "Plumbaginaceae": ("cluster", "#8fb1e8"),
    "Violaceae": ("cup", "#6b4fb8"),
    "Caryophyllaceae": ("star", "#ec7aa0"),
    "Plantaginaceae": ("spike", "#e36f9a"),
    "Campanulaceae": ("cup", "#7e8ee0"),
    "Ranunculaceae": ("cup", "#c64f8e"),
    "Paeoniaceae": ("rose", "#ef8aa8"),
    "Hydrangeaceae": ("pom", "#8fa8e6"),
    "Acanthaceae": ("trumpet", "#e8613c"),
    "Bignoniaceae": ("trumpet", "#f2b134"),
    "Onagraceae": ("trumpet", "#d6338a"),
    "Lythraceae": ("cluster", "#d98ad6"),
    "Portulacaceae": ("cup", "#ef4f7a"),
    "Tropaeolaceae": ("trumpet", "#f2702e"),
    "Papaveraceae": ("cup", "#e2452f"),
}
FRUITING_GENERA = {
    "Solanum": ("round", "#d8322a"),
    "Capsicum": ("long", "#d8322a"),
    "Physalis": ("berry", "#f2b134"),
    "Abelmoschus": ("pod", "#5f9a3a"),
    "Phaseolus": ("pod", "#5f9a3a"),
    "Vigna": ("pod", "#5f9a3a"),
    "Pisum": ("pod", "#6fae46"),
    "Lablab": ("pod", "#8a5fa8"),
    "Cucumis": ("long", "#4f8a3c"),
    "Cucurbita": ("round", "#e88a2c"),
    "Momordica": ("long", "#5f9a3a"),
    "Luffa": ("long", "#5f9a3a"),
    "Lagenaria": ("long", "#9cc26a"),
    "Citrullus": ("round", "#3f7a34"),
    "Fragaria": ("berry", "#d8322a"),
    "Rubus": ("berry", "#5a1f3a"),
    "Vaccinium": ("berry", "#3f4f9a"),
    "Ribes": ("berry", "#c2263a"),
    "Citrus": ("citrus", "#f2c230"),
    "Fortunella": ("citrus", "#f2902e"),
    "Malus": ("round", "#c8322a"),
    "Pyrus": ("oval", "#c8b23a"),
    "Prunus": ("round", "#a8203a"),
    "Mangifera": ("oval", "#f2a92e"),
    "Psidium": ("round", "#b8d46a"),
    "Punica": ("round", "#b8202a"),
    "Carica": ("oval", "#f2a02e"),
    "Musa": ("long", "#f2d03a"),
    "Ananas": ("oval", "#e8a83a"),
    "Passiflora": ("oval", "#6a2f6a"),
    "Vitis": ("berry", "#5a2f6a"),
    "Olea": ("oval", "#4a5a2a"),
    "Morus": ("berry", "#3a1f3a"),
    "Averrhoa": ("oval", "#e8c83a"),
    "Annona": ("round", "#9cc26a"),
    "Manilkara": ("round", "#9a6a3a"),
    "Litchi": ("round", "#d8424a"),
    "Phyllanthus": ("round", "#c8d46a"),
    "Syzygium": ("oval", "#4a2a5a"),
    "Eriobotrya": ("oval", "#f2a02e"),
    "Actinidia": ("oval", "#8a6a3a"),
    "Persea": ("oval", "#3f5a2a"),
}
CLIMATE_TEMPS = {
    "wet tropical": (55, 95),
    "subtropical or tropical": (50, 100),
    "seasonally dry tropical": (50, 100),
    "montane tropical": (45, 85),
    "subtropical": (40, 100),
    "desert or dry shrubland": (45, 105),
    "temperate": (28, 90),
    "subalpine or subarctic": (15, 80),
}
HABIT_WIND = {
    Habit.annual: 25, Habit.perennial: 30, Habit.subshrub: 30, Habit.shrub: 30, Habit.tree: 25, Habit.climber: 20,
    Habit.epiphyte: 20, Habit.geophyte: 30, Habit.grass: 40, Habit.succulent: 35,
}
HABIT_WATER = {
    Habit.annual: 2, Habit.perennial: 3, Habit.subshrub: 3, Habit.shrub: 4, Habit.tree: 5, Habit.climber: 3,
    Habit.epiphyte: 5, Habit.geophyte: 5, Habit.grass: 3, Habit.succulent: 10,
}
CLIMATE_WATER = {"desert or dry shrubland": 4, "seasonally dry tropical": 1}
FORM_LOOKS = {
    Form.bushy_herb: ("oval", "#5a9a40", 14, 14),
    Form.upright_shrub: ("oval", "#4d7d43", 30, 20),
    Form.staked_vine: ("compound", "#4f8a3c", 40, 18),
    Form.low_fruiting_bush: ("oval", "#4f8a3c", 24, 20),
    Form.flower_clump: ("lance", "#5b8f3e", 14, 12),
    Form.flower_spike: ("strap", "#4f8a3c", 20, 10),
    Form.rosette_succulent: ("succulent", "#7fa98a", 8, 10),
    Form.column_cactus: ("needle", "#5f8f5a", 18, 6),
    Form.fern: ("frond", "#4f9a3c", 18, 20),
    Form.grass_tuft: ("strap", "#7aa84a", 24, 16),
    Form.trailing_vine: ("oval", "#5a8f4a", 10, 18),
    Form.climber: ("heart", "#4f8a3c", 48, 18),
    Form.small_tree: ("oval", "#4a7a3a", 60, 30),
    Form.broadleaf_tropical: ("heart", "#3f7a3a", 36, 28),
    Form.bulb: ("strap", "#5f9446", 14, 8),
    Form.palm: ("frond", "#4f8a3c", 60, 36),
}
UNRIPE = "#7fae4a"


def habit(lifeform: str, family: str) -> Habit:
    words = re.findall(r"[a-z]+", lifeform.lower())
    if "succulent" in words or family in ("Cactaceae", "Crassulaceae", "Aizoaceae"):
        return Habit.succulent
    if {"climbing", "climber", "liana"} & set(words):
        return Habit.climber
    if any(word.startswith(("epiphyt", "hemiepiphyt")) for word in words):
        return Habit.epiphyte
    if "bamboo" in words or family in ("Poaceae", "Cyperaceae", "Juncaceae"):
        return Habit.grass
    if any(word.endswith("geophyte") for word in words):
        return Habit.geophyte
    for word in words:
        word = word.removeprefix("hydro")
        if word in ("annual", "biennial"):
            return Habit.annual
        if word in Habit.__members__:
            return Habit(word)
    return Habit.perennial


def category_for(botany: Botany) -> Category:
    if botany.genus in FRUITING_GENERA:
        return Category.fruiting
    if botany.habit is Habit.succulent:
        return Category.succulent
    if botany.family in HERB_FAMILIES and botany.habit in (Habit.annual, Habit.perennial, Habit.subshrub):
        return Category.leafy_herb
    if botany.family in FLOWERS and botany.habit is not Habit.tree:
        return Category.flowering
    if botany.habit in (Habit.shrub, Habit.tree):
        return Category.shrub
    return Category.generic


def form_for(botany: Botany, category: Category) -> Form:
    if botany.family in FAMILY_FORMS:
        return FAMILY_FORMS[botany.family]
    if botany.habit is Habit.tree:
        return Form.small_tree
    if botany.habit is Habit.climber:
        return Form.staked_vine if category is Category.fruiting else Form.climber
    if botany.habit is Habit.geophyte:
        return Form.bulb
    if botany.habit is Habit.epiphyte:
        return Form.broadleaf_tropical
    return {
        Category.succulent: Form.rosette_succulent,
        Category.fruiting: Form.low_fruiting_bush,
        Category.flowering: Form.upright_shrub if botany.habit is Habit.shrub else Form.flower_clump,
        Category.shrub: Form.upright_shrub,
    }.get(category, Form.bushy_herb)


def look_for_estimate(botany: Botany, category: Category, form: Form) -> Look:
    leaf, leaf_color, height_in, spread_in = FORM_LOOKS[form]
    look = {"leaf": leaf, "leaf_color": leaf_color, "leaf_size": 1.0, "height_in": height_in, "spread_in": spread_in,
            "density": 0.7, "flower_shape": "none", "fruit_shape": "none"}
    if category is Category.flowering:
        look["flower_shape"], look["flower_color"] = FLOWERS[botany.family]
    if category is Category.fruiting:
        look["fruit_shape"], look["fruit_color"] = FRUITING_GENERA[botany.genus]
        look |= {"fruit_unripe_color": UNRIPE, "fruit_size": 1.0, "flower_shape": "star", "flower_color": "#f4f0e6"}
    return Look.model_validate(look)


def light_for(botany: Botany, category: Category) -> Light:
    if botany.family in SHADE_FAMILIES or botany.habit is Habit.epiphyte:
        return Light.shade
    if category not in (Category.generic, Category.shrub) or botany.climate == "desert or dry shrubland":
        return Light.full_sun
    return Light.part_sun


def rules(botany: Botany, matched: Literal["species", "genus"]) -> Estimate:
    category = category_for(botany)
    form = form_for(botany, category)
    min_temp_f, max_temp_f = CLIMATE_TEMPS.get(botany.climate, (40, 95))
    return Estimate(
        matched=matched,
        category=category,
        water_interval_days=HABIT_WATER[botany.habit] + CLIMATE_WATER.get(botany.climate, 0),
        min_temp_f=min_temp_f,
        max_temp_f=max_temp_f,
        max_wind_mph=HABIT_WIND[botany.habit],
        light=light_for(botany, category),
        form=form,
        look=look_for_estimate(botany, category, form),
    )


def standard(scientific_name: str) -> Estimate:
    numbers = default_profile(scientific_name)
    form, look = default_look(numbers.category)
    return Estimate(matched="none", light=None, form=form, look=look,
                    **numbers.model_dump(include={"category", "water_interval_days", "min_temp_f", "max_temp_f",
                                                  "max_wind_mph"}))


@cache
def checklist() -> dict[str, str]:
    """Each genus, in lower case, to its lines of the bundled checklist (family, genus, species, life form, climate),
    so a lookup splits only one genus's lines."""
    lines = gzip.decompress(CHECKLIST.read_bytes()).decode().splitlines()
    return {genus.lower(): "\n".join(rows) for genus, rows in groupby(lines, key=lambda line: line.split("\t", 2)[1])}


# The checklist files the garden pea under Lathyrus and leaves Pisum out; Iowa State University Extension's table of
# vegetable families puts peas in the pea family
# (https://yardandgarden.extension.iastate.edu/how-to/crop-rotation-vegetable-garden).
FAMILIES = {"pisum": "Fabaceae"}


def family(scientific_name: str) -> str | None:
    genus = scientific_name.lower().lstrip("×").split()[0]
    block = checklist().get(genus)
    return block.split("\t", 1)[0] if block else FAMILIES.get(genus)


def botany(row: list[str]) -> Botany:
    family, genus, _, lifeform, climate = row
    return Botany(family=family, genus=genus, habit=habit(lifeform, family), climate=climate)


def estimate(scientific_name: str) -> Estimate:
    """A species is the genus and epithet of the name, hybrid marks dropped. A species missing from the checklist is
    estimated from the most common family, life form and climate of its genus's described species; an unknown genus
    gets the standard numbers."""
    words = [word for word in scientific_name.lower().split() if word not in ("×", "x")]
    words = [word.lstrip("×") for word in words]
    block = checklist().get(words[0]) if words else None
    if block is None:
        return standard(scientific_name)
    rows = [line.split("\t") for line in block.splitlines()]
    row = next((row for row in rows if len(words) > 1 and row[2].lower() == words[1]), None)
    if row is not None:
        return rules(botany(row), "species")
    described = [row for row in rows if row[3] and row[4]] or rows
    (family, lifeform, climate), _ = Counter((row[0], row[3], row[4]) for row in described).most_common(1)[0]
    return rules(botany([family, rows[0][1], "", lifeform, climate]), "genus")
