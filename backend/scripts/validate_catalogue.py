import json
import re
import sys
from collections import Counter
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from app.catalogue.service import PLANTS_DIR, load_entries as load_with_model  # noqa: E402

CATEGORIES = {"leafy_herb", "fruiting", "flowering", "succulent", "shrub", "generic"}
LIGHTS = {"full_sun", "part_sun", "shade"}
FORMS = {
    "bushy_herb", "upright_shrub", "staked_vine", "low_fruiting_bush", "flower_clump", "flower_spike",
    "rosette_succulent", "column_cactus", "fern", "grass_tuft", "trailing_vine", "climber", "small_tree",
    "broadleaf_tropical", "bulb", "palm",
}
LEAVES = {"round", "oval", "lance", "needle", "compound", "lobed", "heart", "strap", "succulent", "frond", "split"}
FLOWER_SHAPES = {"none", "star", "cup", "daisy", "trumpet", "spike", "cluster", "rose", "pom"}
FRUIT_SHAPES = {"none", "round", "oval", "long", "pod", "berry", "citrus"}
MODELS = {
    "tomato", "chilli", "capsicum", "brinjal", "okra", "beans", "cucumber", "strawberry", "lemon", "curry_leaf",
    "tulsi", "basil", "mint", "coriander", "spinach", "fenugreek", "rosemary", "thyme", "oregano", "lemongrass",
    "aloe", "jade", "snake_plant", "money_plant", "monstera", "spider_plant", "peace_lily", "zz_plant",
    "areca_palm", "hibiscus", "jasmine", "rose", "marigold", "petunia", "geranium", "bougainvillea", "lavender",
    "chrysanthemum", "periwinkle", "adenium",
}
ENTRY_FIELDS = {
    "key", "name", "scientific_name", "aliases", "category", "water_interval_days", "min_temp_f", "max_temp_f",
    "max_wind_mph", "light", "notes", "model", "form", "look",
}
LOOK_REQUIRED = {"leaf", "leaf_color", "leaf_size", "height_in", "spread_in", "density", "flower_shape", "fruit_shape"}
LOOK_OPTIONAL = {"flower_color", "fruit_color", "fruit_unripe_color", "fruit_size"}
KEY = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


def is_number(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def in_range(value, low, high, integer=False) -> bool:
    return is_number(value) and (isinstance(value, int) or not integer) and low <= value <= high


def nonempty_str(value) -> bool:
    return isinstance(value, str) and value.strip() == value and value != ""


def fold(label: str) -> str:
    return " ".join(label.casefold().split())


def look_errors(look) -> list[str]:
    if not isinstance(look, dict):
        return ["look is not an object"]
    errors = [f"look missing {field}" for field in sorted(LOOK_REQUIRED - look.keys())]
    errors += [f"look has unknown field {field}" for field in sorted(look.keys() - LOOK_REQUIRED - LOOK_OPTIONAL)]
    if look.get("leaf") not in LEAVES:
        errors.append(f"bad leaf {look.get('leaf')!r}")
    for field in ("leaf_color", "flower_color", "fruit_color", "fruit_unripe_color"):
        if field in look and not (isinstance(look[field], str) and HEX.match(look[field])):
            errors.append(f"bad {field} {look[field]!r}")
    if not in_range(look.get("leaf_size"), 0.25, 3):
        errors.append(f"bad leaf_size {look.get('leaf_size')!r}")
    if not in_range(look.get("height_in"), 1, 240):
        errors.append(f"bad height_in {look.get('height_in')!r}")
    if not in_range(look.get("spread_in"), 1, 240):
        errors.append(f"bad spread_in {look.get('spread_in')!r}")
    if not in_range(look.get("density"), 0, 1):
        errors.append(f"bad density {look.get('density')!r}")
    flower = look.get("flower_shape")
    if flower not in FLOWER_SHAPES:
        errors.append(f"bad flower_shape {flower!r}")
    elif (flower == "none") == ("flower_color" in look):
        errors.append("flower_color must be given exactly when flower_shape is not none")
    fruit = look.get("fruit_shape")
    if fruit not in FRUIT_SHAPES:
        errors.append(f"bad fruit_shape {fruit!r}")
    elif fruit != "none" and not {"fruit_color", "fruit_unripe_color", "fruit_size"} <= look.keys():
        errors.append("fruit_color, fruit_unripe_color and fruit_size are required when fruit_shape is not none")
    elif fruit == "none" and ({"fruit_color", "fruit_unripe_color"} & look.keys()):
        errors.append("fruit colours must be omitted when fruit_shape is none")
    if "fruit_size" in look and not in_range(look["fruit_size"], 0.25, 3):
        errors.append(f"bad fruit_size {look['fruit_size']!r}")
    return errors


def entry_errors(entry) -> list[str]:
    if not isinstance(entry, dict):
        return ["entry is not an object"]
    errors = [f"missing {field}" for field in sorted(ENTRY_FIELDS - entry.keys())]
    errors += [f"unknown field {field}" for field in sorted(entry.keys() - ENTRY_FIELDS)]
    if not (isinstance(entry.get("key"), str) and KEY.match(entry["key"])):
        errors.append(f"bad key {entry.get('key')!r}")
    for field in ("name", "scientific_name"):
        if not nonempty_str(entry.get(field)):
            errors.append(f"bad {field} {entry.get(field)!r}")
    aliases = entry.get("aliases")
    if not (isinstance(aliases, list) and all(nonempty_str(alias) for alias in aliases)):
        errors.append(f"bad aliases {aliases!r}")
    if entry.get("category") not in CATEGORIES:
        errors.append(f"bad category {entry.get('category')!r}")
    if not in_range(entry.get("water_interval_days"), 1, 30):
        errors.append(f"bad water_interval_days {entry.get('water_interval_days')!r}")
    if not in_range(entry.get("min_temp_f"), -20, 60, integer=True):
        errors.append(f"bad min_temp_f {entry.get('min_temp_f')!r}")
    if not in_range(entry.get("max_temp_f"), 70, 120, integer=True):
        errors.append(f"bad max_temp_f {entry.get('max_temp_f')!r}")
    if not in_range(entry.get("max_wind_mph"), 10, 60, integer=True):
        errors.append(f"bad max_wind_mph {entry.get('max_wind_mph')!r}")
    if entry.get("light") not in LIGHTS:
        errors.append(f"bad light {entry.get('light')!r}")
    if not (isinstance(entry.get("notes"), str) and len(entry["notes"]) <= 200):
        errors.append(f"bad notes {entry.get('notes')!r}")
    if entry.get("model") is not None and entry.get("model") not in MODELS:
        errors.append(f"bad model {entry.get('model')!r}")
    if entry.get("form") not in FORMS:
        errors.append(f"bad form {entry.get('form')!r}")
    return errors + look_errors(entry.get("look"))


def load_entries() -> list[tuple[str, dict]]:
    entries = []
    for path in sorted(PLANTS_DIR.glob("*.json")):
        data = json.loads(path.read_text())
        if not isinstance(data, list):
            sys.exit(f"{path.name}: top level is not a JSON array")
        entries += [(path.name, entry) for entry in data]
    return entries


def cross_errors(entries: list[tuple[str, dict]]) -> list[str]:
    errors = []
    keys = Counter(entry["key"] for _, entry in entries)
    errors += [f"duplicate key {key!r}" for key, count in keys.items() if count > 1]
    owners: dict[str, tuple[int, str]] = {}
    for position, (filename, entry) in enumerate(entries):
        for label in [entry["name"], *entry["aliases"]]:
            folded = fold(label)
            if folded in owners:
                other, where = owners[folded]
                errors.append(f"{label!r} of {filename} {entry['key']} is already a name or alias in {where}"
                              if other != position else f"{label!r} repeated within {entry['key']}")
            owners.setdefault(folded, (position, f"{filename} {entry['key']}"))
    unused = MODELS - {entry["model"] for _, entry in entries}
    errors += [f"bespoke model {model!r} is used by no entry" for model in sorted(unused)]
    return errors


def main() -> None:
    entries = load_entries()
    errors = [
        f"{filename} {entry.get('key', '?') if isinstance(entry, dict) else '?'}: {error}"
        for filename, entry in entries
        for error in entry_errors(entry)
    ]
    if not errors:
        errors = cross_errors(entries)
    if not errors:
        try:
            load_with_model(PLANTS_DIR)
        except ValueError as exc:
            errors.append(f"pydantic model: {exc}")
    for error in errors:
        print(error)
    counts = Counter(filename for filename, _ in entries)
    for filename, count in sorted(counts.items()):
        print(f"{filename}: {count}")
    print(f"total: {len(entries)}, errors: {len(errors)}")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
