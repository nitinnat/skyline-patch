import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import WITHERED, rosette, shoulder
from crops.shapes import OVAL, grow, mix, palette, wash

LEAF = palette("2c5a24", "86b552")
ROOT = palette("b0153c", "ff5a78")


def skin(u, v, p):
    return wash(mix(mix(*ROOT, .3 + .6 * u), (.98, .96, .92), max(0, .35 - u) * 2.4), p, .04)


def build(crop, stage, fruiting):
    if stage == "seedling":
        return rosette(crop, 4, .1, .07, palette("4f8a33", "a9cd68"), OVAL, petiole=.4, lift=(1.0, .6),
                       droop=(.3, .6), rows=4)
    dormant = stage == "dormant"
    size = .8 if stage == "growing" else 1
    rosette(crop, 8 if dormant else 10, .44 * size, .2 * size, WITHERED if dormant else LEAF, OVAL, petiole=.35,
            lift=(.9, .1) if dormant else (1.3, .6), droop=(.8, 1.5) if dormant else (.35, 1.0), cup=.3, teeth=.35,
            ruffle=.1, rows=9, cols=2, spread=.03, vein=.35)
    shoulder(crop, .055 * size + (.012 if dormant else 0), ROOT, 1.05, .62 if dormant else .5, paint=skin)


grow(build)
