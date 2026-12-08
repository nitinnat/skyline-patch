from math import cos, sin

from kit import UP, direction
from mathutils import Vector
from crops.shapes import (DRY, GOLD, GOLDEN_ANGLE, OVAL, ORIGIN, PETAL, RIPE, ROUND, SCALE, SERRATED, STEM, UNRIPE,
                          blade, bloom, cluster, dried, lathe, palette, pinnate, pod, shoot, sprout, stem)

LEAF = palette("3f7a32", "8fbf4b")
POD = palette("3f7a32", "a6d25c")


def petiole(plant, angle, reach, lift, colors=STEM):
    axis = direction(angle)
    tip = ORIGIN + axis * reach + UP * lift
    stem(plant, [ORIGIN, axis * reach * .5 + UP * lift * .3, tip], .008, colors)
    return tip


def spike(plant, tip, size, colors):
    cluster(plant, tip + UP * .03 * size, 6, .011 * size, colors, spread=.02, sides=4, steps=2)


def umbel(plant, height, size, colors, count=8):
    stem(plant, [ORIGIN, UP * height * .6, UP * height], .006)
    bloom(plant, UP * height, .05 * size, colors, colors, count=count, rise=.1, profile=PETAL, width=.3)


def greens(plant, stage, leaf, profile, count, length, width, stalk=STEM, reach=.05, bolt=None):
    if stage == "seedling":
        return sprout(plant, leaf, profile)
    if stage == "dormant":
        return dried(plant, 4, .07, .14)
    size = SCALE[stage]
    for i in range(count):
        t = i / max(count - 1, 1)
        angle = i * GOLDEN_ANGLE
        tip = petiole(plant, angle, reach * size * (1 - .3 * t), .05 * size + .1 * size * t, stalk)
        blade(plant, tip, angle, length * size * (1 - .25 * t), width * size, leaf, profile,
              .3 + .2 * (1 - t), .2, .1, .3)
    if bolt and stage == "blooming":
        bolt(plant, size)


def bushy(plant, stage, shoots, height, leaf, profile, length, width, flower=None):
    if stage == "seedling":
        return sprout(plant, leaf, profile)
    if stage == "dormant":
        return dried(plant, shoots, height * .6, .1, profile)
    size = SCALE[stage]
    for i in range(shoots):
        angle = i * GOLDEN_ANGLE
        reach = .07 * size * (.7 + .3 * (i % 3))
        h = height * size * (.75 + .25 * (i % 2))
        tip = shoot(plant, ORIGIN, angle, reach, h, .008, STEM)
        mid = ORIGIN + direction(angle) * reach * .34 + UP * h * .61
        for anchor in (mid, tip):
            for side in (-1, 1):
                blade(plant, anchor, angle + side * 1.1, length * size, width * size, leaf, profile, .35, .15, .08, .3)
        if flower and stage == "blooming":
            flower(plant, tip, size)


def mat(plant, stage, count, reach, leaf, length, width, flower=None):
    if stage == "seedling":
        return sprout(plant, leaf, ROUND)
    if stage == "dormant":
        return dried(plant, count // 2, .05, reach, ROUND)
    size = SCALE[stage]
    for i in range(count):
        angle = i * GOLDEN_ANGLE
        start = direction(angle) * reach * size * (i + 1) / count + UP * .01
        blade(plant, start, angle, length * size, width * size, leaf, ROUND, .08, .2, .15, .3)
        if flower and stage == "blooming" and i % 2:
            flower(plant, start + UP * .02, size)


def legume(climb, pod_length, pod_width, flower):
    def build(plant, stage, look):
        if stage == "seedling":
            return sprout(plant, LEAF, OVAL)
        if stage == "dormant":
            return dried(plant, 3, .1, .12, OVAL)
        size = SCALE[stage]
        if climb:
            path = [Vector((.05 * size * cos(i * .7), .05 * size * sin(i * .7), .09 * size * i)) for i in range(8)]
            stem(plant, path, .008 * size + .003)
            nodes = path[1:]
            for i, node in enumerate(nodes):
                pinnate(plant, node, i * .7, .15 * size, 1, LEAF, OVAL, width=.05 * size)
        else:
            nodes = []
            for i in range(5):
                angle = i * GOLDEN_ANGLE
                tip = shoot(plant, ORIGIN, angle, .1 * size, .2 * size, .006)
                pinnate(plant, tip, angle, .15 * size, 1, LEAF, OVAL, width=.05 * size)
                nodes.append(tip)
        if stage == "blooming":
            for node in nodes:
                bloom(plant, node + UP * .02, .03 * size, flower, flower, count=5, rise=.2, profile=PETAL, width=.3)
        if look == "fruit":
            for node in nodes:
                pod(plant, node - UP * .01, node + Vector((.03, 0, -pod_length)), pod_width, POD, (.6, 1, .8, .3), sides=6)
    return build


def tomato(radius, height, fruits, flutes=0):
    def truss(plant, base, angle, reach, colors, size):
        axis = direction(angle)
        end = base + axis * reach - UP * reach * .3
        stem(plant, [base, base + axis * reach * .5 + UP * reach * .1, end], .005)
        for i in range(fruits):
            place = end + direction(i * GOLDEN_ANGLE) * radius * 1.3 - UP * radius * (i % 2)
            lathe(plant, place, radius, height, colors, flutes=flutes)

    def build(plant, stage, look):
        if stage == "seedling":
            return sprout(plant, LEAF, SERRATED)
        if stage == "dormant":
            stem(plant, [ORIGIN, (0, 0, .3)], .012, DRY)
            for k in range(3):
                pinnate(plant, Vector((0, 0, .1 + .07 * k)), k * 2.1, .2, 2, DRY, SERRATED, width=.03)
            return
        size = SCALE[stage]
        stem(plant, [ORIGIN, (0, 0, .35 * size), (.015 * size, 0, .7 * size), (0, 0, .95 * size)], .014 * size + .002)
        for k, z in enumerate((.18, .34, .5, .66, .82)):
            pinnate(plant, Vector((0, 0, z * size)), k * 2.4, .3 * size, 2, LEAF, SERRATED, width=.045 * size)
        if stage == "blooming":
            for k, z in enumerate((.5, .78)):
                bloom(plant, Vector((.03 * size * (1 if k else -1), 0, z * size)), .03 * size, GOLD, GOLD,
                      count=5, profile=PETAL, width=.32)
        if look == "fruit":
            colors = RIPE if stage == "blooming" else UNRIPE
            for k, z in enumerate((.42, .62, .8)):
                truss(plant, Vector((0, 0, z * size)), k * 2.4 + .5, .22 * size, colors, size)
    return build
