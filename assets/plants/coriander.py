import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import greens, umbel
from crops.shapes import CREAM, LOBED, SCALE, palette, run_crop

LEAF = palette("3f7a32", "9bcf5a")


def build(plant, stage, look):
    greens(plant, stage, LEAF, LOBED, 7, .13, .06, reach=.05)
    if stage == "blooming":
        umbel(plant, .4, SCALE[stage], CREAM, count=8)


run_crop(build)
