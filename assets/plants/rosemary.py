import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import herb, sprout
from crops.shapes import NEEDLE, grow, heading, orb, palette

LEAF = palette("2f4a3a", "9db8a2")
WOOD = palette("5a4634", "a08868")
FLOWER = palette("6a80c8", "c4d2ff")


def build(crop, stage, fruiting):
    if stage == "seedling":
        return sprout(crop, .05, .045, LEAF, NEEDLE, .16, pair=5, cotyledon=NEEDLE, cot_width=.25)
    size = .8 if stage == "growing" else 1
    tips = herb(crop, 12, 1.15 * size * (.9 if stage == "dormant" else 1), LEAF, .17, .15, NEEDLE, nodes=13, pair=3,
                stem=WOOD, reach=.55, lean=.6, cup=.6, droop=.1, rows=2, cols=1, stem_width=.011, seed=5, vein=.4)
    if stage == "blooming":
        for k, (at, direction) in enumerate(tips):
            for j in range(4):
                orb(crop, at - direction * (.03 + .07 * j) + heading(k + j * 2.1, 0) * .02, .014, FLOWER, .8,
                    sides=5, rings=2)


grow(build)
