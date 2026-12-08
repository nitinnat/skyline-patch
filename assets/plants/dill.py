import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import greens, umbel
from crops.shapes import GOLD, NEEDLE, SCALE, palette, run_crop

LEAF = palette("3f7a32", "a6d25c")


def build(plant, stage, look):
    greens(plant, stage, LEAF, NEEDLE, 9, .2, .025, reach=.03)
    if stage == "blooming":
        umbel(plant, .5, SCALE[stage], GOLD, count=9)


run_crop(build)
