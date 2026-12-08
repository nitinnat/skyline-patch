import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from math import cos, sin
from random import Random

from mathutils import Vector

from crops.families import SEPAL, cotyledons
from crops.shapes import (GOLDEN, OVAL, ROUND, UP, blossom, calyx, clamp, grow, heading, leaf, mix, orb, palette,
                          seeds, stalk, sweep, wash)

LEAF = palette("1f4a1e", "6fa844")
WINTER = palette("5a2622", "c0683e")
STEM = palette("6a7a3a", "b8c27a")
BERRY = palette("a30f1c", "f8423a")
PALE = palette("b8c87a", "f2f2c8")
PETAL = palette("e4e0d8", "ffffff")
HEART = palette("d8a018", "ffe050")
STRAW = palette("a88a48", "f0dc98")
CROWN = UP * .02


def trifoliate(crop, angle, pitch, length, colours, seed):
    direction = heading(angle, pitch)
    end = CROWN + direction * length
    stalk(crop, [CROWN, CROWN + direction * length * .5 + UP * length * .1, end], .002 + .02 * length, .002 + .012 * length,
          STEM, sides=4, steps=1)
    for j, turn in enumerate((-1.05, 0, 1.05)):
        size = length * (.5 if turn else .58)
        leaf(crop, end, heading(angle + turn, .2), size, size * .78, colours, OVAL, rows=7, cols=2, droop=.6, cup=.4,
             teeth=.13, vein=.35, tint=.05 * j, seed=seed + j)
    return end


def berry(crop, at, size, ripe):
    colours = BERRY if ripe else PALE
    centre = at - UP * size * .75
    rings = orb(crop.gloss, centre, size, colours, 1.3, sides=10, rings=6, taper=.4, dimple=.08,
                paint=lambda u, v, p: wash(mix(*colours, clamp(.2 + .65 * u)), p, .03))
    seeds(crop.gloss, rings, centre, size * .1, (1, .88, .42) if ripe else (.86, .82, .5))
    calyx(crop, at, UP, size * .85, SEPAL, droop=.1, seed=size * 40)


def runner(crop, angle, rng):
    out = heading(angle, 0)
    tip = CROWN + out * .42
    stalk(crop, [CROWN, CROWN + out * .2 + UP * .06, tip], .004, .003, palette("8a3a2a", "c8704a"), sides=3)
    for k in range(3):
        leaf(crop, tip, heading(angle + k * 2.1, .9), .06, .045, LEAF, OVAL, rows=4, cols=1, teeth=.12, seed=k)


def mulch(crop, rng):
    for i in range(46):
        angle = rng.uniform(0, 6.283)
        r = rng.uniform(.06, .3)
        centre = Vector((cos(angle) * r, sin(angle) * r, .006))
        along = heading(rng.uniform(0, 6.283), rng.uniform(-.05, .08)) * rng.uniform(.04, .08)
        sweep(crop, [centre - along, centre + along], [.005, .004], STRAW, sides=3)


def build(crop, stage, fruiting):
    rng = Random(9)
    if stage == "seedling":
        cotyledons(crop, .02, .03, shape=ROUND, width=.7)
        for k in range(2):
            trifoliate(crop, 1.8 + 3 * k, 1.0, .09 - .02 * k, LEAF, k)
        return
    if stage == "dormant":
        mulch(crop, rng)
        for i in range(6):
            trifoliate(crop, i * GOLDEN, .45, .17, WINTER, i)
        return
    size = .8 if stage == "growing" else 1
    count = 9 if stage == "blooming" else 7
    for i in range(count):
        t = i / (count - 1)
        trifoliate(crop, i * GOLDEN + rng.uniform(-.2, .2), 1.25 - .6 * t, (.24 + .1 * t) * size, LEAF, i)
    if stage == "blooming":
        runner(crop, 2.2, rng)
    if stage == "blooming" or fruiting:
        for k in range(3 if fruiting else 5):
            angle = k * 2.4 + .7
            out = heading(angle, 0)
            top = CROWN + out * .1 + UP * .28 * size
            stalk(crop, [CROWN, CROWN + out * .05 + UP * .2 * size, top], .005, .004, STEM, sides=4)
            blossom(crop, top, heading(angle, .9), .045, PETAL, HEART, count=5, cup=.35, seed=k)
    if fruiting:
        ripe = stage == "blooming"
        for k in range(6 if ripe else 4):
            angle = k * 1.1 + .3
            out = heading(angle, 0)
            end = CROWN + out * (.26 + .03 * (k % 2)) * size + UP * .09
            stalk(crop, [CROWN, CROWN + out * .12 + UP * .16 * size, end], .005, .004, STEM, sides=4)
            berry(crop, end, (.045 if ripe else .03) * (1 - .1 * (k % 3)), ripe)


grow(build, fruiting=True)
