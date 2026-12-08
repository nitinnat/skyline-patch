import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import mat, spike
from crops.shapes import PINK, palette, run_crop

LEAF = palette("3f6b2e", "7fa84a")


def build(plant, stage, look):
    mat(plant, stage, 26, .14, LEAF, .06, .03, flower=lambda p, tip, size: spike(p, tip, size, PINK))


run_crop(build)
