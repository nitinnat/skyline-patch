import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from math import cos, sin, tau
from random import Random

from mathutils import Vector

from crops.shapes import UP, clamp, grow, heading, mix, orb, palette, seeds, sweep, wash

LEAF = palette("365e44", "9cc49a")
DRY = palette("8a6a34", "d8bc78")
SKIN = palette("94501a", "e6a850")
FLORET = palette("d8dccb", "ffffff")


def skin(u, v, p):
    return wash(mix(*SKIN, clamp(.2 + .55 * u + .15 * sin(v * tau * 9))), p, .03)


def tube(crop, start, angle, length, radius, colours, lift=1.35, flop=0., rng=None):
    path = []
    for k in range(9):
        t = k / 8
        pitch = lift - (1.6 * t ** 2 if flop else .55 * t ** 1.6)
        reach = length * t
        path.append(start + heading(angle, 0) * reach * cos(pitch) * (.5 + .5 * t) + UP * reach * sin(pitch) *
                    (1 if not flop else .35 + .2 * (1 - t)))
    radii = [radius * (1 - t ** 1.5) * (1.1 - .1 * t) for t in (k / 8 for k in range(9))]
    radii[-1] = 0
    sweep(crop, path, radii, colours, sides=6)


def build(crop, stage, fruiting):
    rng = Random(2)
    if stage == "seedling":
        for k, angle in enumerate((.3, 2.6)):
            tube(crop, UP * .0, angle, .16 - .04 * k, .006, LEAF, lift=1.45, rng=rng)
        return
    dormant = stage == "dormant"
    size = .8 if stage == "growing" else 1
    bulb = .075 * size if not dormant else .085
    orb(crop, UP * bulb * (.2 if not dormant else .55), bulb, SKIN, .9, sides=12, rings=7, taper=-.12, paint=skin)
    neck = UP * bulb * (1.05 if not dormant else 1.4)
    sweep(crop, [neck - UP * bulb * .5, neck, neck + UP * .04], [bulb * .45, bulb * .32, bulb * .26],
          DRY if dormant else palette("8aa66a", "d6e4b4"), sides=8)
    for k in range(8 if not dormant else 7):
        angle = k * 2.4 + rng.uniform(-.2, .2)
        tube(crop, neck + UP * .03, angle, (.75 - .05 * k) * size, .024 * size, DRY if dormant else LEAF,
             lift=1.42 - .05 * k, flop=dormant)
    if stage == "blooming":
        top = Vector((.02, 0, .95))
        sweep(crop, [neck, Vector((.01, 0, .5)), top], [.012, .01, .008], LEAF, sides=6)
        rings = orb(crop, top + UP * .07, .075, FLORET, 1, sides=10, rings=6,
                    paint=lambda u, v, p: wash(mix(*FLORET, .4 + .4 * u), p, .06))
        seeds(crop, rings, top + UP * .07, .012, (.95, .95, .88), every=1)


grow(build)
