from dataclasses import dataclass
from enum import StrEnum

from app.hens.service import EGGS


class Kind(StrEnum):
    dry = "dry"
    pickle = "pickle"
    preserve = "preserve"
    freeze = "freeze"
    infuse = "infuse"
    ferment = "ferment"


class Vessel(StrEnum):
    jar = "jar"
    bottle = "bottle"
    crock = "crock"
    bunch = "bunch"


@dataclass(frozen=True)
class Source:
    title: str
    url: str


# One batch: the method's name, what it takes (catalogue keys, by the larder line each is counted under), how many of
# them one jar, bottle, crock or bunch takes, and the home food preservation page that names the method and the produce.
# Amounts follow each source's yield for one pint or quart, counted in the larder's own fruit, bunches, heads and roots.
@dataclass(frozen=True)
class Method:
    key: str
    name: str
    kind: Kind
    vessel: Vessel
    produce: str
    takes: tuple[str, ...]
    amount: int
    source: Source


NCHFP = "National Center for Home Food Preservation"
BASILS = ("basil", "thai-basil", "lemon-basil", "purple-basil", "cinnamon-basil", "greek-basil", "lettuce-leaf-basil")
MINTS = ("mint", "peppermint", "apple-mint", "pineapple-mint", "mojito-mint", "japanese-mint")
ROSEMARIES = ("rosemary", "trailing-rosemary")
THYMES = ("thyme", "lemon-thyme", "creeping-thyme")
OREGANOS = ("oregano", "greek-oregano", "golden-oregano")
TOMATOES = (
    "tomato", "tomato-cherry", "beefsteak-tomato", "roma-tomato", "grape-tomato", "yellow-pear-tomato", "desi-tomato",
    "black-tomato", "patio-tomato", "tumbling-tomato", "yellow-cherry-tomato",
)

METHODS = (
    Method(
        "dried-herbs", "Dried herbs", Kind.dry, Vessel.bunch, "Rosemary, sage, thyme, parsley, basil, oregano, tarragon, lemon balm or mint",
        (*ROSEMARIES, "sage", "purple-sage", *THYMES, "parsley", "flat-leaf-parsley", *BASILS, *OREGANOS, "tarragon", "lemon-balm", *MINTS),
        1, Source(f"{NCHFP}: Drying herbs", "https://nchfp.uga.edu/how/dry/recipes/herbs/"),
    ),
    Method(
        "chile-ristra", "Chilli ristra", Kind.dry, Vessel.bunch, "Red chillies",
        ("chilli", "kashmiri-chilli", "byadgi-chilli", "guntur-chilli", "cayenne-pepper", "paprika-pepper"),
        12, Source("New Mexico State University Extension: Using chile to make ristras and chile sauce", "https://pubs.nmsu.edu/_e/E327/"),
    ),
    Method(
        "pesto", "Frozen pesto", Kind.freeze, Vessel.jar, "Basil", BASILS,
        2, Source(f"{NCHFP}: Freezing pesto", "https://nchfp.uga.edu/how/freeze/vegetable/freezing-pesto/"),
    ),
    Method(
        "frozen-beans", "Frozen green beans", Kind.freeze, Vessel.jar, "Green beans", ("french-beans", "pole-beans"),
        40, Source(f"{NCHFP}: Freezing beans, green, snap or wax", "https://nchfp.uga.edu/how/freeze/vegetable/freezing-beans-green-snap-or-wax/"),
    ),
    Method(
        "herb-vinegar", "Herb vinegar", Kind.infuse, Vessel.bottle, "Tarragon, basil, dill, rosemary, thyme, chives, mint or oregano",
        ("tarragon", *BASILS, "dill", *ROSEMARIES, *THYMES, "chives", *MINTS, *OREGANOS),
        1, Source(f"{NCHFP}: Flavored vinegars", "https://nchfp.uga.edu/resources/entry/preserving-food-flavored-vinegars"),
    ),
    Method(
        "pickled-peppers", "Pickled hot peppers", Kind.pickle, Vessel.jar, "Hot peppers",
        ("chilli", "jalapeno", "banana-pepper", "cayenne-pepper"),
        8, Source(f"{NCHFP}: Pickled hot peppers", "https://nchfp.uga.edu/how/pickle/vegetable-pickles/pickled-hot-peppers/"),
    ),
    Method(
        "pickled-beets", "Pickled beets", Kind.pickle, Vessel.jar, "Beetroot", ("beetroot",),
        3, Source(f"{NCHFP}: Pickled beets", "https://nchfp.uga.edu/how/can/relishes-jam-jellies-pickles/pickled-beets"),
    ),
    Method(
        "dill-pickles", "Dill pickles", Kind.ferment, Vessel.crock, "Pickling cucumbers", ("cucumber", "gherkin"),
        6, Source(f"{NCHFP}: Dill pickles", "https://nchfp.uga.edu/how/ferment/recipes/dill-pickles/"),
    ),
    Method(
        "sauerkraut", "Sauerkraut", Kind.ferment, Vessel.crock, "Cabbage", ("cabbage", "red-cabbage"),
        1, Source(f"{NCHFP}: Sauerkraut", "https://nchfp.uga.edu/how/pickle/fermented-pickles/sauerkraut"),
    ),
    Method(
        "tomato-sauce", "Tomato sauce", Kind.preserve, Vessel.bottle, "Tomatoes", TOMATOES,
        15, Source(f"{NCHFP}: Standard tomato sauce", "https://nchfp.uga.edu/how/can/how-do-i-can-tomatoes/standard-tomato-sauce/"),
    ),
    Method(
        "marmalade", "Citrus marmalade", Kind.preserve, Vessel.jar, "Lemons, oranges or grapefruit",
        ("lemon", "meyer-lemon", "seedless-lemon", "orange", "grapefruit"),
        4, Source(f"{NCHFP}: Citrus marmalade", "https://nchfp.uga.edu/how/make-jam-jelly/marmalades/citrus-marmalade/"),
    ),
    Method(
        "strawberry-jam", "Strawberry jam", Kind.preserve, Vessel.jar, "Strawberries",
        ("strawberry", "alpine-strawberry", "everbearing-strawberry", "white-strawberry"),
        12, Source(f"{NCHFP}: Strawberry jam with pectin", "https://nchfp.uga.edu/how/make-jam-jelly/jams/strawberry-jam-pectin/"),
    ),
    # "Pack no more than one dozen peeled, hard-cooked eggs loosely into a warm, pre-sterilized quart jar."
    Method(
        "pickled-eggs", "Pickled eggs", Kind.pickle, Vessel.jar, "The farm's eggs", (EGGS,),
        12, Source(f"{NCHFP}: Pickled eggs", "https://nchfp.uga.edu/how/pickle/pickled-eggs/pickled-eggs/"),
    ),
    # "Three tablespoons of the egg mixture (one cube) equal one whole egg", so a pint, 32 tablespoons, holds ten.
    Method(
        "frozen-eggs", "Frozen eggs", Kind.freeze, Vessel.jar, "The farm's eggs", (EGGS,),
        10, Source(f"{NCHFP}: Freezing eggs", "https://nchfp.uga.edu/how/freeze/dairy-products/freezing-eggs/"),
    ),
)

BY_KEY = {method.key: method for method in METHODS}
MethodKey = StrEnum("MethodKey", {method.key: method.key for method in METHODS})
