import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import DRY, herb, sprout
from crops.shapes import OVAL, grow, palette, spike

LEAF = palette("2b6a1f", "a3d65c")
STEM = palette("4e7f2e", "a9c870")
WOOD = palette("6a5434", "b09464")
FLOWER = palette("dcd6dc", "ffffff")


def build(crop, stage, fruiting):
    if stage == "seedling":
        return sprout(crop, .07, .06, LEAF, OVAL, .65, cotyledon=OVAL, cot_width=.7)
    dormant = stage == "dormant"
    size = .8 if stage == "growing" else 1
    tips = herb(crop, 8, .75 * size, palette("3a4a24", "8a8a4a") if dormant else LEAF, .2 * size * (.7 if dormant else 1),
                .62, OVAL, nodes=3 if dormant else 4, stem=WOOD if dormant else STEM, reach=.6, lean=.8,
                cup=.65, droop=.8, rows=6, cols=2, tip=not dormant, stem_width=.014, seed=2)
    if stage == "blooming" or dormant:
        for at, direction in tips[::1 if stage == "blooming" else 2]:
            spike(crop, at, direction, .2, WOOD if dormant else STEM, DRY if dormant else FLOWER, whorls=5, width=.18)


grow(build)
