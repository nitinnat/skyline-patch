import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import harvested, rosette
from crops.shapes import OVAL, grow, palette

LEAF = palette("1e4a24", "5f9a3e")
STEMS = [palette("a3122a", "ef4a5c"), palette("d9a21a", "ffe066"), palette("c94a7a", "ff9ac0"),
         palette("b8c6a0", "f4f6e6"), palette("d2601e", "ffa04a")]


def build(crop, stage, fruiting):
    if stage == "seedling":
        return rosette(crop, 5, .14, .08, LEAF, OVAL, petiole=.4, stems=STEMS, ribs=STEMS, lift=(1.2, .7),
                       droop=(.3, .6), rows=4)
    if stage == "dormant":
        return harvested(crop, LEAF, shape=OVAL, petiole=.4, stems=STEMS, ribs=STEMS, rows=4, size=.18)
    size = .8 if stage == "growing" else 1
    rosette(crop, 13 if stage == "blooming" else 10, .62 * size, .3 * size, LEAF, OVAL, petiole=.42, stems=STEMS,
            ribs=STEMS, lift=(1.42, .85), droop=(.25, .8), cup=.4, ruffle=.25, rows=9, cols=3, stalk_width=.02,
            vein=.15)


grow(build)
