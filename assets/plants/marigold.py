import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from math import tau
from random import Random

from crops.families import DRY, cotyledons, frond
from crops.shapes import GOLDEN, ORIGIN, ROUND, UP, grow, heading, leaf, orb, palette, stalk

LEAF = palette("1f4a22", "6a9e48")
STEM = palette("3f6a2c", "8aaa5a")
WILT = palette("5a5a30", "a49a5a")
PETALS = palette("d4560c", "ffb02a")
FADED = palette("8a5a2a", "d0a060")
BUD = palette("3f6a2c", "a6c46a")


def pom(crop, centre, size, colours, seed=0):
    for layer in range(3):
        t = layer / 2
        count = 8 - 2 * layer
        length = size * (1 - .3 * t)
        for i in range(count):
            angle = seed + i * tau / count + layer * .6
            leaf(crop, centre + UP * size * .35 * t, heading(angle, .05 + 1.0 * t), length, length * .85, colours,
                 ROUND, rows=3, cols=1, droop=.3, cup=.5, ruffle=.35, vein=-.1, tint=.2 * t - .08, seed=i + layer)
    orb(crop, centre + UP * size * .5, size * .3, colours, .7, sides=6, rings=3)
    orb(crop, centre - UP * size * .2, size * .3, STEM, 1.1, sides=5, rings=2)


def build(crop, stage, fruiting):
    rng = Random(11)
    if stage == "seedling":
        top = cotyledons(crop, .06, .05, width=.3)
        for k in range(2):
            frond(crop, top, heading(1.9 + 3.1 * k, .9), .09, LEAF, pairs=2, width=.3, teeth=.4, rows=3,
                  rachis=.002, seed=k)
        return
    dormant = stage == "dormant"
    size = .8 if stage == "growing" else 1
    height = .8 * size * (.85 if dormant else 1)
    tops = []
    for i in range(6):
        angle = i * GOLDEN
        h = height * rng.uniform(.75, 1.0) * (1 - .2 * (i % 3 == 2))
        out = heading(angle, 0)
        path = stalk(crop, [ORIGIN, out * .08 + UP * h * .4, out * .2 + UP * h * .8, out * .24 + UP * h],
                     .011, .005, WILT if dormant else STEM, sides=4)
        for k in range(3):
            at = path[int((k + 1) / 4.3 * (len(path) - 1))]
            frond(crop, at, heading(angle + (k - 1) * 1.2, .55), .42 * (1.1 - .2 * k) * size * (.8 if dormant else 1),
                  WILT if dormant else LEAF, pairs=3, width=.32, teeth=.4, rows=3, droop=.55 if not dormant else 1.4,
                  rachis=.005, seed=i * 4 + k)
        tops.append(path[-1])
    for k, top in enumerate(tops):
        if dormant:
            orb(crop, top + UP * .02, .035, DRY, 1.4, sides=7, rings=4)
            if k in (0, 3):
                pom(crop, top + UP * .04, .06, FADED, k)
        elif stage == "blooming":
            pom(crop, top + UP * .03, .09 * rng.uniform(.85, 1.1), PETALS, k)
        else:
            orb(crop, top + UP * .02, .028, BUD, 1.3, sides=7, rings=4)


grow(build)
