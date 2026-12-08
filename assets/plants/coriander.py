import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import cotyledons, frond
from crops.shapes import LANCE, ORIGIN, UP, fan, grow, heading, palette, stalk, umbel

LEAF = palette("2a6224", "8ec75a")
STEM = palette("4f7f36", "a6c878")
FLOWER = palette("e6d8e0", "ffffff")
SEED = palette("7a6034", "c8a464")
STRAW = palette("8a7444", "d2bc7c")


def basal(crop, count, size, colours, seed=0):
    for i in range(count):
        t = i / max(count - 1, 1)
        angle = i * 2.4 + seed
        direction = heading(angle, 1.25 - .7 * t)
        end = direction * size * 1.4 + UP * .01
        stalk(crop, [UP * .01, end * .5 + UP * size * .2, end], .006, .004, STEM, sides=4, steps=1)
        fan(crop, end, heading(angle, .2), size * (.7 + .3 * t), colours, lobes=3, depth=.3, spread=1.9,
            per_lobe=5, dome=.18, wave=.1, seed=i, point=.8)


def build(crop, stage, fruiting):
    if stage == "seedling":
        cotyledons(crop, .05, .055, width=.22)
        return basal(crop, 2, .04, LEAF)
    dormant = stage == "dormant"
    size = .8 if stage == "growing" else 1
    if not dormant:
        basal(crop, 12 if stage == "blooming" else 10, .11 * size, LEAF)
    if stage == "blooming" or dormant:
        for k, (angle, scale) in enumerate([(0, 1), (2.3, .85), (4.4, .75)]):
            top = heading(angle, 0) * .08 + UP * .62 * scale
            path = stalk(crop, [ORIGIN, heading(angle, 0) * .02 + UP * .3 * scale, top], .01, .005,
                         STRAW if dormant else STEM, sides=4)
            for j in range(2):
                frond(crop, path[int((j + 1) / 3.5 * (len(path) - 1))], heading(angle + 1.5 + 2.4 * j, .5), .16,
                      STRAW if dormant else LEAF, pairs=3, width=.12, teeth=0., shape=LANCE, rows=2, droop=.8,
                      stem=STRAW if dormant else STEM, rachis=.003, seed=j)
            umbel(crop, top, .08, STRAW if dormant else STEM, SEED if dormant else FLOWER, rays=7, dome=.3)


grow(build)
