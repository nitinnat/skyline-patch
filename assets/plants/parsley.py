import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import greens, umbel
from crops.shapes import RIPPLED, SCALE, palette, run_crop

LEAF = palette("2f6b2e", "5fa84a")
FLOWER = palette("9bb85a", "d6e88a")


def build(plant, stage, look):
    greens(plant, stage, LEAF, RIPPLED, 8, .14, .06)
    if stage == "blooming":
        umbel(plant, .4, SCALE[stage], FLOWER, count=8)


run_crop(build)
