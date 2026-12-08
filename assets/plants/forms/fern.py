import sys
from math import cos, sin, tau
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, UP, direction, export_forms, gray


def fiddlehead(s, a, height):
    out = direction(a)
    base = out * .03
    path = [base, base + UP * height * .6 + out * .03, base + UP * height + out * .06]
    for i in range(9):
        b = i / 8 * 4.2
        r = .045 * (1 - i / 10)
        path.append(base + UP * (height + r * sin(b)) + out * (.06 + r * (1 - cos(b))))
    s.tube(path, [.009] * 3 + [.009 * (1 - i / 11) for i in range(9)], sides=4, channel="leaf",
           palette=(.65, .9))


def frond_layer(s, count, scale, droop=0):
    for k in range(count):
        a = k * GOLDEN
        inner = 1 - k / (count - 1)
        lift = .35 + 2.6 * inner ** 1.4 - droop
        length = (.6 + .45 * inner) * scale * s.rng.uniform(.9, 1.08)
        keep, tone = s.keep(), s.leaf_tone()
        if keep:
            s.card(direction(a) * .02 + UP * .03, direction(a, lift), UP, length, length * .42, "fern",
                   segs=(7, 4), fold=.12, cup=-.35, curl=1.1 + .5 * (1 - inner) + droop, twist=s.jitter(.4),
                   tone=tone, bend=.5)


def build(s):
    s.crown = Vector((0, 0, .3)), Vector((.6, .6, .55))
    frond_layer(s, 26, 1, .6 if s.stage == "dormant" else 0)
    if s.stage != "dormant":
        for k in range(3):
            fiddlehead(s, k * tau / 3 + .5, .3 + .08 * k)


def seedling(s):
    s.crown = Vector((0, 0, .3)), Vector((.6, .6, .55))
    frond_layer(s, 9, 1.1)
    fiddlehead(s, 1, .5)
    fiddlehead(s, 3.5, .4)


export_forms(build, "fern", seedling=seedling)
