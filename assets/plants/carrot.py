import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import WITHERED, frondy
from crops.shapes import UP, grow, mix, palette, sweep, wash

LEAF = palette("29561f", "8cbf4e")
ROOT = palette("c4520c", "ff9a2e")


def skin(u, v, p):
    return wash(mix(*ROOT, .35 + .5 * u - .25 * (int(u * 14) % 2) * (1 - u)), p, .03)


def root(crop, radius, rise):
    path = [UP * (radius * (rise - 1 - 4 * (1 - k / 6))) for k in range(7)] + [UP * radius * rise]
    radii = [radius * (k / 6) ** .7 for k in range(7)] + [0]
    radii[-2] = radius * .85
    sweep(crop.gloss, path, radii, ROOT, sides=10, paint=skin)


def build(crop, stage, fruiting):
    if stage == "seedling":
        return frondy(crop, 4, .14, LEAF, lift=(1.2, .8), pairs=3, width=.25, teeth=.55, rachis=.004)
    dormant = stage == "dormant"
    size = .8 if stage == "growing" else 1
    frondy(crop, 9 if dormant else 11, (.45 if dormant else .62) * size, WITHERED if dormant else LEAF,
           lift=(1.0, .35) if dormant else (1.45, .75), droop=1.3 if dormant else 1.0, pairs=5, width=.46, teeth=.5,
           rachis=.006)
    root(crop, .05 * size + (.01 if dormant else 0), .6 if dormant else .35)


grow(build)
