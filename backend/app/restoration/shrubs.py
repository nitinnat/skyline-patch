"""Native shrubs and small trees for a woodland edge, by the broad regions of `natives`. Bloom months, flower colours and
native range are as the Lady Bird Johnson Wildflower Center gives them; fruiting months, and the autumn colour where
the Center gives none, come from the other sources listed. `autumn` is None where no source names the colour."""

from dataclasses import dataclass
from typing import Literal

from app.restoration.natives import Region

ShrubForm = Literal["serviceberry", "dogwood", "redbud", "elder", "beautyberry", "sumac"]
AutumnColour = Literal["red", "orange", "yellow", "purple"]


@dataclass(frozen=True)
class Shrub:
    symbol: str
    name: str
    latin: str
    bloom: tuple[int, ...]
    colours: tuple[str, ...]
    fruit: tuple[int, ...]
    fruit_colour: str
    autumn: AutumnColour | None
    evergreen: bool
    regions: tuple[str, ...]
    sources: tuple[str, ...]
    form: ShrubForm


def shrubs_for(region: Region | None) -> list[Shrub]:
    return [shrub for shrub in SHRUBS if region and region.key in shrub.regions]


WF = "https://www.wildflower.org/plants/result.php?id_plant="
FEIS = "https://www.fs.usda.gov/database/feis/plants/"
NCSU = "https://plants.ces.ncsu.edu/plants/"

SHRUBS = (
    Shrub(
        "AMAR3",
        "Common serviceberry",
        "Amelanchier arborea",
        (4, 5),
        ("white",),
        (6, 7),
        "purple",
        "red",
        False,
        ("northeast", "southeast", "midwest"),
        (WF + "AMAR3", FEIS + "tree/amearb/all.html"),
        "serviceberry",
    ),
    Shrub(
        "AMAL2",
        "Saskatoon serviceberry",
        "Amelanchier alnifolia",
        (4, 5, 6),
        ("white",),
        (7, 8, 9),
        "blue",
        "orange",
        False,
        ("great_plains", "mountain_west", "pacific_northwest", "california"),
        (WF + "AMAL2", FEIS + "shrub/amealn/all.html"),
        "serviceberry",
    ),
    Shrub(
        "PRVI",
        "Chokecherry",
        "Prunus virginiana",
        (4, 5, 6, 7),
        ("white",),
        (8,),
        "purple",
        "yellow",
        False,
        ("northeast", "midwest", "great_plains", "mountain_west", "southwest", "pacific_northwest", "california"),
        (WF + "PRVI", NCSU + "prunus-virginiana/"),
        "serviceberry",
    ),
    Shrub(
        "PRAM",
        "American plum",
        "Prunus americana",
        (4, 5, 6),
        ("white",),
        (8, 9),
        "red",
        "red",
        False,
        ("northeast", "southeast", "midwest", "great_plains", "mountain_west"),
        (WF + "PRAM",),
        "dogwood",
    ),
    Shrub(
        "COFL2",
        "Flowering dogwood",
        "Cornus florida",
        (2, 3, 4, 5, 6),
        ("white", "pink"),
        (8, 9, 10),
        "red",
        "red",
        False,
        ("northeast", "southeast", "midwest"),
        (WF + "COFL2", NCSU + "cornus-florida/"),
        "dogwood",
    ),
    Shrub(
        "CECA4",
        "Eastern redbud",
        "Cercis canadensis",
        (3, 4, 5),
        ("pink",),
        (9, 10),
        "brown",
        "yellow",
        False,
        ("northeast", "southeast", "midwest", "great_plains"),
        (WF + "CECA4", FEIS + "tree/cercan/all.html", NCSU + "cercis-canadensis/"),
        "redbud",
    ),
    Shrub(
        "CEOR9",
        "California redbud",
        "Cercis orbiculata",
        (3, 4, 5),
        ("pink", "purple"),
        (7, 8, 9),
        "brown",
        None,
        False,
        ("southwest", "california"),
        (WF + "CEOR9", FEIS + "shrub/cerorb/all.html"),
        "redbud",
    ),
    Shrub(
        "SANIC4",
        "American black elderberry",
        "Sambucus nigra ssp. canadensis",
        (5, 6),
        ("white",),
        (8, 9),
        "purple",
        "yellow",
        False,
        ("northeast", "southeast", "midwest", "great_plains"),
        (WF + "SANIC4", NCSU + "sambucus-canadensis/"),
        "elder",
    ),
    Shrub(
        "SANIC5",
        "Blue elderberry",
        "Sambucus nigra ssp. cerulea",
        (3, 4, 5, 6, 7, 8, 9),
        ("white", "yellow"),
        (8, 9, 10),
        "blue",
        None,
        False,
        ("mountain_west", "southwest", "pacific_northwest", "california"),
        (WF + "SANIC5", FEIS + "shrub/samnigc/all.html"),
        "elder",
    ),
    Shrub(
        "VIDE",
        "Southern arrowwood",
        "Viburnum dentatum",
        (5, 6, 7),
        ("white",),
        (7, 8, 9),
        "blue",
        "red",
        False,
        ("northeast", "southeast", "midwest"),
        (WF + "VIDE", NCSU + "viburnum-dentatum/"),
        "elder",
    ),
    Shrub(
        "CAAM2",
        "American beautyberry",
        "Callicarpa americana",
        (5, 6, 7),
        ("pink", "white"),
        (8, 9, 10, 11),
        "purple",
        "yellow",
        False,
        ("southeast",),
        (WF + "CAAM2", FEIS + "shrub/calame/all.html"),
        "beautyberry",
    ),
    Shrub(
        "RHTR",
        "Skunkbush sumac",
        "Rhus trilobata",
        (3, 4),
        ("yellow", "white"),
        (7, 8, 9, 10),
        "red",
        None,
        False,
        ("great_plains", "mountain_west", "southwest", "pacific_northwest", "california"),
        (WF + "RHTR", FEIS + "shrub/rhutri/all.html"),
        "sumac",
    ),
    Shrub(
        "HEAR5",
        "Toyon",
        "Heteromeles arbutifolia",
        (4, 5, 6, 7, 8, 9),
        ("white",),
        (9, 10, 11, 12),
        "red",
        None,
        True,
        ("california",),
        (WF + "HEAR5", FEIS + "shrub/hetarb/all.html"),
        "dogwood",
    ),
)
