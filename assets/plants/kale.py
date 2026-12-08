import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from random import Random

from crops.families import rosette
from crops.shapes import LANCE, ORIGIN, UP, grow, heading, leaf, palette, stalk

LEAF = palette("23463a", "8fb39c")
STEM = palette("6f8f72", "c6d8c2")


def build(crop, stage, fruiting):
    if stage == "seedling":
        return rosette(crop, 5, .14, .07, LEAF, LANCE, petiole=.3, stem=STEM, lift=(1.2, .6), droop=(.3, .7),
                       ruffle=.4, teeth=.25, rows=5)
    rng = Random(3)
    dormant = stage == "dormant"
    size = .8 if stage == "growing" else 1
    height = .55 if dormant else .22 * size
    spine = stalk(crop, [ORIGIN, (.01, 0, height * .5), (0, .01, height)], .035, .025, STEM, sides=7)
    if dormant:
        for k in range(9):
            at = spine[int((k + 1) / 10 * (len(spine) - 1))]
            angle = k * 2.4
            leaf(crop, at + heading(angle, 0) * .03, heading(angle, -.2), .025, .03, STEM, LANCE, rows=2, cols=1,
                 droop=0, cup=0)
    count = 9 if dormant else (14 if stage == "blooming" else 11)
    for i in range(count):
        t = i / (count - 1)
        angle = i * 2.4 + rng.uniform(-.2, .2)
        at = spine[-1] - UP * (height * .6 * t * (0 if dormant else 1))
        length = (.3 if dormant else .62 * size) * (.5 + .5 * t ** .6)
        direction = heading(angle, 1.35 - .75 * t)
        end = at + direction * length * .3
        stalk(crop, [at, end], .012, .008, STEM, sides=4, steps=1)
        leaf(crop, end, direction, length * .75, length * .42, LEAF, LANCE, rows=16, cols=2, droop=.4 + .6 * t,
             cup=.45, ruffle=.35, waves=2.5, teeth=.18, frill=.4, vein=.4, tint=.12 - .15 * t + rng.uniform(-.05, .05), seed=i)


grow(build)
