import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import harvested, rosette
from crops.shapes import SPOON, grow, palette

LEAF = palette("1f4a1f", "6fa846")
STEM = palette("5c8a3a", "b4d47a")


def build(crop, stage, fruiting):
    if stage == "seedling":
        return rosette(crop, 5, .13, .07, LEAF, SPOON, petiole=.35, stem=STEM, lift=(1.1, .6), droop=(.3, .7), rows=4)
    if stage == "dormant":
        return harvested(crop, LEAF, shape=SPOON, petiole=.35, stem=STEM, rows=4)
    size = .8 if stage == "growing" else 1
    rosette(crop, 15 if stage == "blooming" else 11, .4 * size, .24 * size, LEAF, SPOON, petiole=.38, stem=STEM,
            lift=(1.2, .45), droop=(.3, 1.0), cup=.35, ruffle=.1, rows=8, cols=2, vein=.3)


grow(build)
