import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import greens, umbel
from crops.shapes import PINK, OVAL, SCALE, UP, lathe, palette, run_crop

LEAF = palette("3b6b2e", "6aa04a")
STALK = palette("8a1f3c", "c8465f")
BULB = palette("6a0f2a", "b02a4a")


def build(plant, stage, look):
    greens(plant, stage, LEAF, OVAL, 7, .2, .09, stalk=STALK, reach=.06)
    if stage in ("growing", "blooming"):
        lathe(plant, UP * .035, .045, .06, BULB)
    if stage == "blooming":
        umbel(plant, .35, SCALE[stage], PINK, count=5)


run_crop(build)
