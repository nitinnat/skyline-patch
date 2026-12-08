import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import WITHERED, rosette, shoulder
from crops.shapes import OVAL, grow, mix, palette, wash

LEAF = palette("23421f", "6e9a42")
RED = palette("6e0f2c", "c0305a")
ROOT = palette("4a0820", "a3204a")


def skin(u, v, p):
    return wash(mix(*ROOT, .25 + .55 * u), p, .05)


def build(crop, stage, fruiting):
    if stage == "seedling":
        return rosette(crop, 5, .13, .06, LEAF, OVAL, petiole=.45, stem=RED, rib=RED, lift=(1.2, .7), droop=(.3, .6),
                       rows=5)
    dormant = stage == "dormant"
    size = .8 if stage == "growing" else 1
    rosette(crop, 9 if dormant else 12, .5 * size, .26 * size, WITHERED if dormant else LEAF, OVAL, petiole=.42,
            stem=RED, rib=RED, lift=(.9, .1) if dormant else (1.35, .7), droop=(.8, 1.5) if dormant else (.3, .9),
            cup=.35, ruffle=.22, rows=8, cols=3, spread=.05, stalk_width=.014, vein=.1)
    shoulder(crop, .08 * size + (.02 if dormant else 0), ROOT, .95, .62 if dormant else .5, paint=skin)


grow(build)
