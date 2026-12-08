import sys
from math import pi
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, ORIGIN, UP, direction, export_forms, gray, point_on, tangent_on


def build(s):
    s.crown = Vector((0, 0, .32)), Vector((.55, .55, .5))
    for k in range(30):
        a = k * GOLDEN
        inner = k / 29
        keep, tone = s.keep(), s.leaf_tone()
        if keep:
            s.card(direction(a) * .02 + UP * .02, direction(a, 1.6 - 1.1 * inner), UP, .42 + .16 * inner,
                   .14, "lance", segs=(4, 2), fold=.45, curl=1.1 + .5 * inner, tone=tone, twist=s.jitter(.4))
    count = 21
    for k in range(count):
        a = k * GOLDEN + .5
        r = .4 * ((k + .5) / count) ** .5
        height = .55 + .35 * (1 - r / .4) ** .7 + s.jitter(.05)
        if s.stage != "blooming":
            height *= .8
        top = direction(a) * r + UP * height
        stem = [direction(a) * .02, direction(a) * (r * .35) + UP * height * .5, top]
        s.tube(stem, [.008, .006, .005], sides=4, channel="leaf", palette=(.55, .8), cap=False)
        axis = (UP + direction(a) * (.4 + r)).normalized()
        if k % 2:
            s.leaves_along(stem, 2, .14, .35, "lance", start=.3, end=.55, lift=.4, segs=(2, 2), fold=.4,
                           curl=.5, spin=a)
        if s.bloom:
            s.flower(top, axis, .11 + s.jitter(.012), petals=6, segs=(2, 2), cup=.3, curl=-.35, width=.62,
                     heart=.24, spin=a)
        elif s.stage == "growing":
            s.bud(top - axis * .01, axis, .05, .016, sides=5, tone=(.45, .8))
        elif s.stage == "dormant" and k % 3 == 0:
            s.dome(top, axis, .02, ((.55, .45, .3), (.32, .25, .18)), sides=5)


def seedling(s):
    s.crown = Vector((0, 0, .3)), Vector((.5, .5, .5))
    for k in range(6):
        a = k * GOLDEN
        s.card(UP * .02, direction(a, 1.8 - .25 * k), UP, .7 - .04 * k, .2, "lance", segs=(3, 2), fold=.45,
               curl=.8, tone=gray(.9 + .02 * k))


export_forms(build, "flower_clump", seedling=seedling)
