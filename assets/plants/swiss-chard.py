import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import greens
from crops.shapes import OVAL, palette, run_crop

LEAF = palette("2f6b3a", "6fb36a")
STALK = palette("c23b4b", "f08a6a")


def build(plant, stage, look):
    greens(plant, stage, LEAF, OVAL, 7, .22, .09, stalk=STALK, reach=.07)


run_crop(build)
