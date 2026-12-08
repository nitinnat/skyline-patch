import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import greens
from crops.shapes import OVAL, palette, run_crop

LEAF = palette("2f6b2e", "6aa84a")


def build(plant, stage, look):
    greens(plant, stage, LEAF, OVAL, 9, .17, .06)


run_crop(build)
