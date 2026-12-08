import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import greens, petiole
from crops.shapes import GOLD, GOLDEN_ANGLE, LOBED, ORIGIN, PETAL, SCALE, UP, bloom, direction, palette, pinnate, run_crop, stem

LEAF = palette("2f6b2e", "6fa84a")
ORANGE = palette("d7701f", "ffb53a")


def build(plant, stage, look):
    if stage in ("seedling", "dormant"):
        return greens(plant, stage, LEAF, LOBED, 5, .18, .07)
    size = SCALE[stage]
    for i in range(5):
        angle = i * GOLDEN_ANGLE
        tip = petiole(plant, angle, .1 * size, .06 * size)
        pinnate(plant, tip, angle, .12 * size, 3, LEAF, LOBED, width=.035 * size)
    if stage == "blooming":
        for i in range(3):
            head = direction(i * 2.1) * .06 * size + UP * .2 * size * (.7 + .3 * (i % 2))
            stem(plant, [ORIGIN, head * .6, head], .004)
            bloom(plant, head, .045 * size, ORANGE, GOLD, count=12, rise=.1, profile=PETAL, width=.32)


run_crop(build)
