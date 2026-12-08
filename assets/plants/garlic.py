import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from random import Random

from mathutils import Vector

from crops.shapes import STRAP, UP, curve, grow, heading, leaf, orb, palette, sweep, wash

LEAF = palette("355e48", "a3c6a0")
DRY = palette("8a6a34", "d8bc78")
STALK = palette("6f9a6a", "c8dcb8")
BULB = palette("cfc4b4", "fbf6ee")


def build(crop, stage, fruiting):
    rng = Random(8)
    if stage == "seedling":
        sweep(crop, [UP * 0, UP * .06], [.006, .005], STALK, sides=5)
        for k in range(2):
            leaf(crop, UP * (.04 + .02 * k), heading(k * 3.1, 1.2), .14, .02, LEAF, STRAP, rows=5, cols=1, droop=.6,
                 cup=.6)
        return
    dormant = stage == "dormant"
    size = .8 if stage == "growing" else 1
    height = .3 * size
    orb(crop, UP * (.0 if not dormant else .03), .065, BULB, .85, sides=10, rings=6,
        paint=lambda u, v, p: wash(BULB[0] if (int(v * 20) % 2) else BULB[1], p, .03))
    sweep(crop, [UP * .02, UP * height * .6, UP * height], [.022, .018, .014], DRY if dormant else STALK, sides=7)
    count = 8
    for k in range(count):
        t = k / (count - 1)
        at = UP * (.04 + height * .95 * t)
        colours = DRY if dormant and k < 5 else (palette("6a7a3a", "c4c27a") if dormant else LEAF)
        length = (.62 - .2 * t) * size
        leaf(crop, at, heading(k * 3.1 + rng.uniform(-.3, .3), 1.1 - .2 * t), length, length * .11, colours, STRAP,
             rows=10, cols=2, droop=(2.2 if dormant and k < 5 else 1.4), cup=.7, twist=rng.uniform(-.4, .4),
             tint=.1 * t, seed=k)
    if stage == "blooming":
        path = curve([UP * height, UP * (height + .35), Vector((.08, 0, height + .55)), Vector((.16, 0, height + .42)),
                      Vector((.12, 0, height + .3)), Vector((.05, 0, height + .38))], 3)
        sweep(crop, path, [.009] * len(path), STALK, sides=5)
        end = path[-1]
        direction = (path[-1] - path[-2]).normalized()
        sweep(crop, [end, end + direction * .03, end + direction * .1], [.016, .014, 0], palette("b8c8a8", "eef2e2"),
              sides=6)


grow(build)
