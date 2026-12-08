import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import harvested, rosette
from crops.shapes import ROUND, grow, palette

LEAF = palette("3f7f2a", "c4e27e")


def build(crop, stage, fruiting):
    if stage == "seedling":
        return rosette(crop, 6, .14, .1, LEAF, ROUND, petiole=0, lift=(1.2, .5), droop=(.3, .8), ruffle=.2, rows=4)
    if stage == "dormant":
        return harvested(crop, LEAF, shape=ROUND, petiole=0, ruffle=.3, rows=4)
    size = .8 if stage == "growing" else 1
    rosette(crop, 18 if stage == "blooming" else 14, .42 * size, .36 * size, LEAF, ROUND, petiole=0,
            lift=(1.4, .22), droop=(.2, 1.15), cup=.6, ruffle=.25, teeth=.05, frill=.18, rows=12, cols=3, vein=.3, tint=(.12, -.1))


grow(build)
