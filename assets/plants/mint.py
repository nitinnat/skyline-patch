import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import herb, sprout
from crops.shapes import OVAL, grow, palette, spike

LEAF = palette("23532a", "86bf62")
STEM = palette("4f3a3e", "927076")
FLOWER = palette("a98ac4", "e8d6f4")


def build(crop, stage, fruiting):
    if stage == "seedling":
        return sprout(crop, .06, .05, LEAF, OVAL, .65, teeth=.15, cotyledon=OVAL, cot_width=.7)
    if stage == "dormant":
        return herb(crop, 12, .1, palette("2f4a2a", "7a9a5a"), .08, .65, OVAL, nodes=2, stem=STEM, reach=1.4,
                    lean=1.3, teeth=.15, rows=4, cols=1, seed=4, tip=True)
    size = .8 if stage == "growing" else 1
    tips = herb(crop, 10, .6 * size, LEAF, .15 * size, .62, OVAL, nodes=5, stem=STEM, reach=.55, lean=.85,
                cup=.35, droop=.6, teeth=.16, rows=5, cols=1, tip=True, seed=4, vein=.35)
    if stage == "blooming":
        for at, direction in tips[::2]:
            spike(crop, at, direction, .12, STEM, FLOWER, whorls=5, width=.2)


grow(build)
