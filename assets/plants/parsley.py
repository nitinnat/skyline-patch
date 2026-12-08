import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import cotyledons, frondy
from crops.shapes import OVAL, grow, palette

LEAF = palette("1d4a1d", "6fa83e")


def build(crop, stage, fruiting):
    if stage == "seedling":
        cotyledons(crop, .05, .045, width=.25)
        return frondy(crop, 2, .1, LEAF, lift=(1.1, .9), pairs=1, width=.65, teeth=.4, shape=OVAL, rachis=.002)
    size = .8 if stage == "growing" else 1
    dormant = stage == "dormant"
    frondy(crop, 12 if dormant else 18, (.4 if dormant else .55) * size,
           LEAF if not dormant else palette("1d3f1d", "5a8a3a"), lift=(1.4, .75), droop=1.0, pairs=2, width=.85,
           teeth=.4, shape=OVAL, rows=4, rachis=.006, spread=1.1)


grow(build)
