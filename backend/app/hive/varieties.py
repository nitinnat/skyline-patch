from dataclasses import dataclass
from enum import StrEnum

from app.catalogue.lookup.estimate import checklist
from app.catalogue.service import get
from app.models import CareProfile


class Variety(StrEnum):
    citrus_blossom = "citrus_blossom"
    herb = "herb"
    wildflower = "wildflower"


@dataclass(frozen=True)
class Note:
    name: str
    note: str
    source: str


VARIETIES = "https://honey.com/about-honey/honey-varietals"
MONOFLORAL = "https://en.wikipedia.org/wiki/Monofloral_honey"
NOTES = {
    Variety.citrus_blossom: Note(
        "Citrus blossom honey",
        "Honey mostly from citrus flowers is sold as orange blossom honey, often from a mix of citrus; it is usually "
        "light in colour and mild in flavour.",
        VARIETIES,
    ),
    Variety.herb: Note(
        "Herb honey",
        "Bees on mint-family herbs make honeys named for them: lavender honey is light yellow, woody and floral, wild "
        "thyme honey dark amber, and sage honey almost never crystallizes.",
        MONOFLORAL,
    ),
    Variety.wildflower: Note(
        "Wildflower honey",
        "Honey from many flowers, none of them most of it, is called wildflower honey: amber to dark amber, with mild "
        "floral notes.",
        VARIETIES,
    ),
}


def bloom_variety(profile: CareProfile) -> Variety:
    """Citrus is its own genus; the herbs are the mint family, Lamiaceae, by the bundled checklist; every other bloom
    goes to the wildflower. A plant outside the catalogue is kept under its scientific name, when it has one."""
    entry = get(profile.catalogue_key) if profile.catalogue_key else None
    genus = (entry.scientific_name if entry else profile.species_key).lower().split()[0]
    if genus == "citrus":
        return Variety.citrus_blossom
    block = checklist().get(genus)
    if block and block.startswith("Lamiaceae\t"):
        return Variety.herb
    return Variety.wildflower


def variety_of(blend: dict[str, float], honey: float) -> Variety:
    """A honey is named for one source only when most of it came from there (Monofloral honey: "predominantly from the
    nectar of a single plant species"). Honey made before the hive kept its blend counts to no one source."""
    top = max(blend, key=blend.__getitem__, default=None)
    return Variety(top) if top and honey and blend[top] > honey / 2 else Variety.wildflower
