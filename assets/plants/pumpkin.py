import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import greens
from crops.shapes import GOLD, GOLDEN_ANGLE, LOBED, PETAL, SCALE, UP, blade, bloom, direction, lathe, palette, run_crop, stem

LEAF = palette("2f6b2e", "7fb84a")
FRUIT = palette("c4560f", "ffa23a")
UNRIPE = palette("3f7a32", "9ccf5a")


def build(plant, stage, look):
    if stage in ("seedling", "dormant"):
        return greens(plant, stage, LEAF, LOBED, 4, .2, .12, reach=.12)
    size = SCALE[stage]
    for i in range(6):
        angle = i * GOLDEN_ANGLE
        vine = direction(angle)
        stem(plant, [vine * .05, vine * .15 * size + UP * .01, vine * .3 * size + UP * .01], .008)
        blade(plant, vine * .3 * size + UP * .02, angle, .2 * size, .17 * size, LEAF, LOBED, .08, .05, .1, .5)
    if stage == "blooming":
        bloom(plant, direction(.5) * .2 * size + UP * .05, .07 * size, GOLD, GOLD, count=5, rise=.15, profile=PETAL, width=.35)
    if look == "fruit":
        ripe = stage == "blooming"
        lathe(plant, UP * .05 * size, .12 * size if ripe else .07 * size, .1 * size, FRUIT if ripe else UNRIPE, sides=10, flutes=.08)


run_crop(build, ("blooming-fruit", "growing-fruit"))
