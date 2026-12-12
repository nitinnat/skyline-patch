import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from math import sin

from crops.families import DRY, herb, sprout
from crops.shapes import ROUND, grow, heading, mix, orb, palette, wash

LEAF = palette("2f5a26", "93bd5e")
STEM = palette("5a4a36", "a08a6a")
FLOWER = palette("c47aa8", "f6d2ea")


def cluster(crop, at, size, colours):
    orb(crop, at, size, colours, .7, sides=6, rings=3,
        paint=lambda u, v, p: wash(mix(*colours, .3 + .5 * u + .3 * sin(v * 40 + u * 17)), p, .08))


def build(crop, stage, fruiting):
    if stage == "seedling":
        return sprout(crop, .05, .035, LEAF, ROUND, .85, pair=4, cotyledon=ROUND, cot_width=.8)
    dormant = stage == "dormant"
    size = .8 if stage == "growing" else 1
    herb(crop, 16, .32 * size if not dormant else .16, palette("3a4a2a", "7f8f58") if dormant else LEAF, .1 * size,
         .85, ROUND, nodes=4, stem=STEM, reach=.75, lean=1.0, cup=.35, droop=.4, rows=4, cols=1, seed=6, tip=True)
    if stage == "blooming" or dormant:
        tips = herb(crop, 6, .72 * size, LEAF, .05, .8, ROUND, nodes=3, stem=STEM, reach=.3, lean=.4, rows=3,
                    cols=1, seed=9) if not dormant else herb(crop, 5, .55, palette("6a5434", "b09464"), .02, .5,
                                                             ROUND, nodes=1, stem=STEM, reach=.3, lean=.4, rows=2,
                                                             cols=1, seed=9)
        for at, direction in tips:
            for j in range(3):
                cluster(crop, at + direction * .015 + heading(j * 2.1, 0) * .018, .02, DRY if dormant else FLOWER)


grow(build)
