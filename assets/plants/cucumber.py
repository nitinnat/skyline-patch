import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from math import sin
from random import Random

from mathutils import Vector

from crops.families import (BAMBOO, SQUASH_LEAF, SQUASH_STEM, WILT, gourd, squash_seedling, tendril_from,
                            zucchini_skin)
from crops.shapes import fan, grow, heading, palette, star, stalk, sweep

FRUIT = palette("1e4a1e", "8cba5c")
OLD = palette("b88a22", "f2d466")
FLOWER = palette("e0a818", "ffe25a")


def trellis(crop, height):
    for x in (-.22, .22):
        sweep(crop, [(x, 0, -.02), (x, 0, height)], [.02, .016], BAMBOO, sides=5)
    for k in range(5):
        z = height * (.18 + .19 * k)
        sweep(crop, [(-.24, 0, z), (.24, 0, z)], [.008, .008], BAMBOO, sides=4)


def build(crop, stage, fruiting):
    if stage == "seedling":
        return squash_seedling(crop)
    rng = Random(6)
    dormant = stage == "dormant"
    height = 1.85 * (.8 if stage == "growing" else 1)
    trellis(crop, 1.9)
    colours = WILT if dormant else SQUASH_LEAF
    stem = palette("6a5434", "b09464") if dormant else SQUASH_STEM
    vines = []
    for v in range(2):
        path = [Vector((-.15 + .3 * v + .12 * sin(i * 1.3 + v), .03 * sin(i), height * i / 8)) for i in range(9)]
        vines.append(stalk(crop, path, .012, .006, stem, sides=5, steps=3))
    for v, path in enumerate(vines):
        for n in range(7 if not dormant else 5):
            at = path[int((n + .5) / 7 * (len(path) - 1))]
            angle = (1.5 if n % 2 else -1.5) + rng.uniform(-.5, .5) + (0 if v else 3.1)
            end = at + heading(angle, .6) * .1
            stalk(crop, [at, end], .007, .005, stem, sides=4, steps=1)
            fan(crop, end, heading(angle, .2 - (.6 if dormant else 0)), .2 * (.75 if dormant else 1), colours,
                lobes=5, depth=.22, spread=2.5, rings=3, per_lobe=4, dome=.15, wave=.06, seed=n + v * 9,
                point=2.5)
            if n % 2 and not dormant:
                tendril_from(crop, at, angle + 3.1, .07)
            if stage == "blooming" and n % 2 == 0 and not fruiting:
                star(crop, at + heading(angle + 1, 0) * .04, heading(angle + 1, .3), .045, FLOWER, FLOWER, reflex=.3)
            if (fruiting and n in (1, 3, 4)) or (dormant and n == 2 and v == 0):
                length = .36 if dormant else .32 if stage == "blooming" else .16
                start = at + heading(angle + 1.6, 0) * .03
                gourd(crop, start, heading(angle + 1.6, -1.35), length, length * .17, OLD if dormant else FRUIT,
                      bend=.06, profile=(.6, .9, 1, 1, 1, .97, .9, .7), paint=zucchini_skin(OLD if dormant else FRUIT, 6))
                if not dormant and stage == "blooming":
                    star(crop, start + heading(angle + 1.6, -1.35) * length, heading(angle, -1.3), .03, FLOWER, FLOWER,
                         reflex=.2)


grow(build, fruiting=True)
