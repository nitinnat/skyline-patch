import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.shapes import (GOLDEN_ANGLE, PURPLE, SCALE, STRAP, UP, blade, cluster, dried, lathe, palette, run_crop,
                          sprout, stem)

LEAF = palette("4f7a6a", "8fb8a0")
BULB = palette("d8cdb8", "fbf6ea")


def build(plant, stage, look):
    if stage == "seedling":
        return sprout(plant, LEAF, STRAP)
    if stage == "dormant":
        return dried(plant, 4, .08, .05, STRAP)
    size = SCALE[stage]
    lathe(plant, UP * .025, .03, .05, BULB)
    for i in range(5):
        blade(plant, UP * .03, i * GOLDEN_ANGLE, .28 * size, .022, LEAF, STRAP, .3, .15, .05, .2)
    if stage == "blooming":
        stem(plant, [UP * .03, UP * .25 * size, UP * .38 * size], .005)
        cluster(plant, UP * .4 * size, 7, .014 * size, PURPLE, spread=.03)


run_crop(build)
