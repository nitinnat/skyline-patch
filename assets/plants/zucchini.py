import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from kit import direction

from crops.families import greens, petiole
from crops.shapes import GOLD, GOLDEN_ANGLE, LOBED, PETAL, SCALE, UP, blade, bloom, palette, pod, run_crop

LEAF = palette("2f6b2e", "7fb84a")
FRUIT = palette("1f4f22", "3f7a33")


def build(plant, stage, look):
    if stage in ("seedling", "dormant"):
        return greens(plant, stage, LEAF, LOBED, 4, .2, .1, reach=.12)
    size = SCALE[stage]
    for i in range(5):
        angle = i * GOLDEN_ANGLE
        tip = petiole(plant, angle, .22 * size, .1 * size)
        blade(plant, tip, angle, .24 * size, .18 * size, LEAF, LOBED, .2, .1, .15, .5)
    if stage == "blooming":
        for i in range(2):
            bloom(plant, direction(i * 3) * .18 * size + UP * .05 * size, .07 * size, GOLD, GOLD, count=5, rise=.15, profile=PETAL, width=.4)
    if look == "fruit":
        for i in range(3):
            start = direction(i * 2.1) * .12 * size + UP * .03 * size
            pod(plant, start, start + direction(i * 2.1) * .15 * size, .03 * size, FRUIT, (.9, 1, 1, .8), sides=7)


run_crop(build, ("blooming-fruit", "growing-fruit"))
