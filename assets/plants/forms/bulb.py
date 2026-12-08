import sys
from math import tau
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, UP, direction, export_forms, gray, tangent_on


def build(s):
    s.crown = Vector((0, 0, .35)), Vector((.4, .4, .6))
    dormant = s.stage == "dormant"
    for k in range(11):
        a = k * GOLDEN
        keep, tone = s.keep(max(s.leafiness, .7)), s.leaf_tone()
        if keep:
            s.card(direction(a) * .015, direction(a, 3 - .25 * k - (2.4 if dormant else 0)), UP,
                   .72 - .03 * k, .12, "strap", segs=(9, 2), fold=.5, curl=.7 + .12 * k - (.3 if dormant else 0),
                   twist=s.jitter(.5), tone=tone)
    if dormant:
        return
    for k in range(3):
        a = k * tau / 3 + .4
        height = (.95 - .1 * k) * (.7 if s.stage == "growing" else 1)
        top = direction(a) * (.05 + .02 * k) + UP * height
        stem = [direction(a) * .01, direction(a) * .03 + UP * height * .5, top]
        s.tube(stem, [.011, .009, .008], sides=5, channel="leaf", palette=(.6, .85), cap=False)
        axis = (tangent_on(stem, 1) + UP).normalized()
        if s.bloom:
            s.flower(top - axis * .02, axis, .13, petals=6, cell="tepal", cup=1.05, curl=.25, width=.62,
                     segs=(4, 3), heart=0, spin=a)
            s.bud(top - axis * .01, axis, .07, .012, channel="detail", sides=4, tone=(.9, 1))
        else:
            s.bud(top - axis * .01, axis, .1, .03, sides=6, tone=(.35, .75))


def seedling(s):
    s.crown = Vector((0, 0, .3)), Vector((.5, .5, .5))
    for k in range(3):
        s.card(UP * .01, direction(k * 2.3, 4), UP, .9 - .15 * k, .12, "lance", segs=(5, 2), fold=.5,
               curl=.4 + .2 * k, tone=gray(.95))


export_forms(build, "bulb", seedling=seedling)
