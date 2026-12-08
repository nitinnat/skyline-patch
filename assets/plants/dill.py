import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import cotyledons, frond
from crops.shapes import NEEDLE, ORIGIN, UP, grow, heading, palette, stalk, umbel

LEAF = palette("3a6a4e", "a8d0a0")
STEM = palette("4e7a52", "b0cfa0")
GOLD = palette("b89a1e", "f2dc4a")
SEED = palette("7a6034", "c8a464")
STRAW = palette("8a7444", "d2bc7c")


def build(crop, stage, fruiting):
    if stage == "seedling":
        top = cotyledons(crop, .06, .05, width=.15)
        return frond(crop, top, heading(1.6, 1.2), .1, LEAF, pairs=3, width=.1, teeth=.0, shape=NEEDLE, rows=2)
    dormant = stage == "dormant"
    size = .8 if stage == "growing" else 1
    height = 1.15 * size * (.9 if dormant else 1)
    stems = [(0, 1.), (2.2, .82), (4.3, .7)] if stage != "growing" else [(0, 1.), (2.6, .75)]
    for k in range(4):
        frond(crop, UP * .01, heading(k * 1.7, .5), .34 * size, STRAW if dormant else LEAF, pairs=6, width=.08,
              teeth=0., shape=NEEDLE, rows=2, droop=1.0, stem=STRAW if dormant else STEM, rachis=.004, seed=k + 20)
    for angle, scale in stems:
        top = heading(angle, 0) * .05 * scale + UP * height * scale
        path = stalk(crop, [ORIGIN, heading(angle, 0) * .015 + UP * height * .5 * scale, top], .014, .007,
                     STRAW if dormant else STEM, sides=5)
        for k in range(5 if not dormant else 2):
            at = path[int((k + .5) / 6 * (len(path) - 1))]
            frond(crop, at, heading(angle + k * 2.4, .7), .46 * (1 - .15 * k) * size,
                  STRAW if dormant else LEAF, pairs=6, width=.08, teeth=0., shape=NEEDLE, rows=2, droop=.9,
                  stem=STRAW if dormant else STEM, rachis=.004, spread=.8, seed=k)
        if stage == "blooming" or dormant:
            umbel(crop, top, .13 * scale, STRAW if dormant else STEM, SEED if dormant else GOLD, rays=11, dome=.25)


grow(build)
