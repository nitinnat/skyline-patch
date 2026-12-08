import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.shapes import (PURPLE, SCALE, STRAP, UP, blade, cluster, lathe, palette, run_crop, stem, dried,
                          GOLDEN_ANGLE, sprout)

LEAF = palette("3f7a32", "9bcf5a")
BULB = palette("c9b48a", "f6ead0")


def build(plant, stage, look):
    if stage == "seedling":
        return sprout(plant, LEAF, STRAP)
    if stage == "dormant":
        return dried(plant, 5, .08, .06, STRAP)
    size = SCALE[stage]
    lathe(plant, UP * .025, .03, .05, BULB)
    for i in range(6):
        blade(plant, UP * .03, i * GOLDEN_ANGLE, .3 * size, .018, LEAF, STRAP, .45, .25, .05, .2)
    if stage == "blooming":
        stem(plant, [UP * .03, UP * .4 * size], .006)
        cluster(plant, UP * .42 * size, 14, .012 * size, PURPLE, spread=.035)


run_crop(build)
