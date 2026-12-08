import sys
from math import sin, tau
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, UP, direction, export_forms, gray


def crown(s, top, count, scale, droop=0):
    for k in range(count):
        a = k * GOLDEN
        inner = 1 - k / (count - 1)
        lift = .3 + 2.4 * inner ** 1.5 - droop
        length = (.62 + .1 * inner) * scale * s.rng.uniform(.92, 1.06)
        keep, tone = s.keep(max(s.leafiness, .65)), s.leaf_tone()
        if keep:
            s.card(top + direction(a) * .02, direction(a, lift), UP, length, length * .5, "palm", segs=(7, 4),
                   fold=-.3, cup=-.15, curl=1.2 + .6 * (1 - inner) + droop, twist=s.jitter(.3), tone=tone, bend=.5)


def build(s):
    height = .5
    s.crown = Vector((0, 0, height + .1)), Vector((.6, .6, .45))
    s.shade = .55
    profile = [(height * k / 15, (.06 - .02 * k / 15) * (1 + .1 * (1 - k / 15) ** 4)) for k in range(16)]
    s.lathe(Vector((0, 0, -.01)), Vector((.03, 0, 1)), profile, sides=10, channel="stem", cell="bark",
            radius=lambda t, a: 1 + .07 * abs(sin(t * 45)),
            tone=lambda t, a: gray(.62 + .3 * abs(sin(t * 45)) ** .5 + .08 * t))
    top = Vector((.015, 0, height))
    for k in range(6):
        a = k * tau / 6
        s.card(top - UP * .06, direction(a, 2.2), direction(a), .1, .07, "strap", segs=(2, 2), fold=.2, curl=.2,
               tone=gray(.7), channel="stem", light=direction(a, .5))
    crown(s, top, 15, 1, .5 if s.stage == "dormant" else 0)


def seedling(s):
    s.crown = Vector((0, 0, .3)), Vector((.6, .6, .55))
    for k in range(5):
        s.card(UP * .01, direction(k * 2.4, 2.6 - .3 * k), UP, .95 - .1 * k, .5, "palm", segs=(5, 4), fold=-.3,
               cup=-.15, curl=.9 + .2 * k, tone=gray(.92 + .02 * k))


export_forms(build, "palm", seedling=seedling)
