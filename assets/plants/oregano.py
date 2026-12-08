import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import bushy, spike
from crops.shapes import PINK, ROUND, palette, run_crop

LEAF = palette("3f6b2e", "79a64a")


def build(plant, stage, look):
    bushy(plant, stage, 7, .2, LEAF, ROUND, .06, .03, flower=lambda p, tip, size: spike(p, tip, size, PINK))


run_crop(build)
