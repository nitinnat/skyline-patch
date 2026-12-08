import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from math import cos, pi, sin, tau
from random import Random

from mathutils import Vector

from crops.families import SQUASH_LEAF, SQUASH_STEM, squash_flower, squash_leaf, squash_seedling, tendril_from
from crops.shapes import UP, clamp, grow, heading, mix, orb, palette, stalk, sweep, wash

ORANGE = palette("b8480c", "ffa53c")
YOUNG = palette("3c6e2a", "a8cc62")
DEAD = palette("5c4a30", "a68a5c")
WOOD = palette("5a4a2a", "b0a070")


def skin(colours, ribs=10):
    def paint(u, v, p):
        groove = abs(cos(ribs * pi * v)) ** .4
        return wash(mix(*colours, clamp(.18 + .55 * groove + .25 * u)), p, .03)
    return paint


def pumpkin(crop, centre, radius, colours):
    orb(crop.gloss, centre + UP * radius * .7, radius, colours, .72, sides=20, rings=8, ribs=10, rib=.1, dimple=.3,
        paint=skin(colours))
    top = centre + UP * radius * 1.12
    sweep(crop, [top - UP * .02, top + UP * radius * .25, top + Vector((radius * .18, 0, radius * .38))],
          [radius * .13, radius * .1, radius * .08], WOOD, sides=5, ribs=5, rib=.2)


def vine(crop, angle, length, stage, rng, k):
    dormant = stage == "dormant"
    path = [Vector((cos(angle + .25 * sin(i)) * length * i / 6, sin(angle + .25 * sin(i)) * length * i / 6,
                    .02 + .015 * sin(i * 1.7))) for i in range(7)]
    path = stalk(crop, path, .022, .01, DEAD if dormant else SQUASH_STEM, sides=5, steps=2)
    nodes = 3 if dormant else 4
    for n in range(nodes):
        at = path[int((n + .6) / nodes * (len(path) - 1))]
        side = angle + (1.3 if n % 2 else -1.3)
        if dormant:
            squash_leaf(crop, at, side, .2, DEAD, rise=.3, pitch=-.2, reach=.4, droop=.8, seed=n + k,
                        stem=DEAD)
            continue
        squash_leaf(crop, at, side + rng.uniform(-.3, .3), .36 - .04 * n, SQUASH_LEAF, rise=1.2, pitch=.35,
                    reach=1.1, seed=n + k)
        tendril_from(crop, at, angle - side, .1)
        if stage == "blooming" and n == 2:
            squash_flower(crop, at + UP * .02, heading(angle, .9), .2)
    return path


def build(crop, stage, fruiting):
    if stage == "seedling":
        return squash_seedling(crop)
    rng = Random(5)
    for k in range(3):
        vine(crop, k * tau / 3 + .4, 1.05 if stage != "growing" else .75, stage, rng, k * 5)
    patch = heading(.4 + tau / 6, 0) * .5
    if stage == "dormant":
        return pumpkin(crop, patch, .3, ORANGE)
    if fruiting:
        ripe = stage == "blooming"
        pumpkin(crop, patch, .3 if ripe else .15, ORANGE if ripe else YOUNG)


grow(build, fruiting=True)
