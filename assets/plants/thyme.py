import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from math import sin

from crops.families import herb, sprout
from crops.shapes import LANCE, grow, mix, orb, palette, wash

LEAF = palette("3c5440", "a3b894")
WOOD = palette("5a4634", "9a8064")
FLOWER = palette("b07ab8", "f0d4f2")


def build(crop, stage, fruiting):
    if stage == "seedling":
        return sprout(crop, .04, .03, LEAF, LANCE, .5, pair=4, cot_width=.5)
    dormant = stage == "dormant"
    size = .8 if stage == "growing" else 1
    tips = herb(crop, 20, .3 * size * (.85 if dormant else 1), palette("4a5444", "9aa08a") if dormant else LEAF,
                .075, .5, LANCE, nodes=8, stem=WOOD, reach=.8, lean=1.0, cup=.4, droop=.3, rows=2, cols=1,
                stem_width=.004, seed=8, tip=True)
    if stage == "blooming":
        for at, direction in tips:
            orb(crop, at + direction * .01, .016, FLOWER, .8, sides=5, rings=3,
                paint=lambda u, v, p: wash(mix(*FLOWER, .3 + .5 * u + .3 * sin(v * 40 + u * 17)), p, .08))


grow(build)
