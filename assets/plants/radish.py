import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import greens, umbel
from crops.shapes import PINK, LOBED, SCALE, UP, lathe, palette, run_crop

LEAF = palette("3f7a32", "8fbf4b")
BULB = palette("a3142a", "e8334a")


def build(plant, stage, look):
    greens(plant, stage, LEAF, LOBED, 7, .2, .08, reach=.04)
    if stage in ("growing", "blooming"):
        lathe(plant, UP * .035, .036, .05, BULB)
    if stage == "blooming":
        umbel(plant, .35, SCALE[stage], PINK, count=4)


run_crop(build)
