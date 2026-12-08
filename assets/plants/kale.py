import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import greens
from crops.shapes import RIPPLED, palette, run_crop

LEAF = palette("3d6b5a", "7fa88a")
STALK = palette("7fa06a", "c2d69a")


def build(plant, stage, look):
    greens(plant, stage, LEAF, RIPPLED, 7, .26, .11, stalk=STALK, reach=.08)


run_crop(build)
