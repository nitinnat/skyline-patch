import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import greens, petiole
from crops.shapes import CREAM, GOLD, GOLDEN_ANGLE, RIPE, SCALE, SERRATED, UP, bloom, direction, lathe, palette, pinnate, run_crop

LEAF = palette("2f6b2e", "6fb33a")


def build(plant, stage, look):
    if stage in ("seedling", "dormant"):
        return greens(plant, stage, LEAF, SERRATED, 4, .1, .04, reach=.1)
    size = SCALE[stage]
    for i in range(4):
        angle = i * GOLDEN_ANGLE
        tip = petiole(plant, angle, .14 * size, .05 * size)
        pinnate(plant, tip, angle, .14 * size, 1, LEAF, SERRATED, width=.05 * size)
    if stage == "blooming":
        for i in range(3):
            bloom(plant, direction(i * 2.1) * .07 * size + UP * .05 * size, .03 * size, CREAM, GOLD, count=5, rise=.1)
    if look == "fruit":
        colors = RIPE if stage == "blooming" else palette("c9dc7a", "f2f0b0")
        for i in range(4):
            lathe(plant, direction(i * 1.6) * .12 * size + UP * .015, .02, .034, colors)


run_crop(build, ("blooming-fruit", "growing-fruit"))
