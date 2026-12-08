import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import bushy, spike
from crops.shapes import CREAM, OVAL, palette, run_crop

LEAF = palette("2f6b2e", "6fb33a")


def build(plant, stage, look):
    bushy(plant, stage, 6, .22, LEAF, OVAL, .07, .035, flower=lambda p, tip, size: spike(p, tip, size, CREAM))


run_crop(build)
