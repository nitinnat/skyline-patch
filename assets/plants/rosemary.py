import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.shapes import BLUE, GOLDEN_ANGLE, NEEDLE, ORIGIN, PETAL, SCALE, UP, WOOD, blade, bloom, direction, palette, run_crop, shoot, sprout

NEEDLES = palette("2f5a3a", "6f9a6a")
DORMANT_NEEDLES = palette("5b6b4a", "8f9a6a")


def build(plant, stage, look):
    if stage == "seedling":
        return sprout(plant, NEEDLES, NEEDLE)
    size = SCALE[stage]
    leaves = DORMANT_NEEDLES if stage == "dormant" else NEEDLES
    for i in range(6):
        angle = i * GOLDEN_ANGLE
        reach = .08 * size * (.6 + .2 * (i % 3))
        height = .3 * size * (.7 + .3 * (i % 2))
        tip = shoot(plant, ORIGIN, angle, reach, height, .01, WOOD)
        axis = direction(angle)
        for k in range(1, 7):
            t = k / 7
            anchor = axis * reach * t + UP * height * t
            for side in (-1, 1):
                blade(plant, anchor, angle + side * .9, .06 * size, .014, leaves, NEEDLE, .6, .05, 0, .3)
        if stage == "blooming":
            bloom(plant, tip + UP * .01, .025 * size, BLUE, BLUE, count=5, rise=.1, profile=PETAL, width=.3)


run_crop(build)
