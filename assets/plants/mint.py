import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import bushy, spike
from crops.shapes import OVAL, PURPLE, palette, run_crop

LEAF = palette("2f6b3a", "58a86a")


def build(plant, stage, look):
    bushy(plant, stage, 6, .22, LEAF, OVAL, .09, .04, flower=lambda p, tip, size: spike(p, tip, size, PURPLE))


run_crop(build)
