import sys
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, UP, direction, export_forms, gray, rgb, tangent_on

SPADIX = rgb("efe2a8"), rgb("c9b46a")


def leaves(s, count, scale, droop=0):
    for k in range(count):
        a = k * GOLDEN
        inner = 1 - k / max(count - 1, 1)
        reach = (.12 + .2 * (1 - inner)) * scale
        height = (.38 + .42 * inner) * scale
        end = direction(a) * reach + UP * height
        petiole = [direction(a) * .02, direction(a) * reach * .25 + UP * height * .6, end]
        s.tube(petiole, [.016, .012, .009], sides=5, channel="leaf", palette=(.55, .85), cap=False)
        keep, tone = s.keep(max(s.leafiness, .6)), s.leaf_tone()
        if keep:
            length = (.56 - .1 * inner) * scale * s.rng.uniform(.9, 1.1)
            s.card(end - tangent_on(petiole, 1) * .01, direction(a, .7 + .4 * inner - droop),
                   UP + direction(a) * .2, length, length * .52, "paddle", segs=(8, 4), fold=.18, cup=.12,
                   curl=.9 + .3 * (1 - inner) + droop, twist=s.jitter(.3), tone=tone, bend=.45)


def build(s):
    s.crown = Vector((0, 0, .5)), Vector((.55, .55, .55))
    s.shade = .55
    leaves(s, 16, 1, .6 if s.stage == "dormant" else 0)
    if s.stage != "dormant":
        s.bud(Vector((.01, 0, .3)), UP + direction(2, 0) * .1, .45, .03, channel="leaf", sides=6, tone=(.75, 1))
    if not s.bloom:
        return
    for k in range(2):
        a = k * 3.1 + .8
        top = direction(a) * .12 + UP * (.92 - .1 * k)
        stalk = [direction(a) * .02, direction(a) * .06 + UP * .5, top]
        s.tube(stalk, [.009, .007, .006], sides=4, channel="leaf", palette=(.6, .85), cap=False)
        face = direction(a + 3.14, .4)
        s.card(top - UP * .05, (UP + face * .3).normalized(), face, .2, .12, "tepal", segs=(3, 2), fold=.0,
               cup=.6, curl=-.25, tone=gray(1), channel="flower", bend=.3, light=face)
        s.bud(top - UP * .04 + face * .015, UP + face * .15, .11, .012, channel="detail", sides=5, tone=(.85, 1))


def seedling(s):
    s.crown = Vector((0, 0, .5)), Vector((.55, .55, .55))
    leaves(s, 3, 1.5)


export_forms(build, "broadleaf_tropical", seedling=seedling)
