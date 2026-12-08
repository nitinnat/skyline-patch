import sys
from math import tau
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, UP, direction, export_forms, gray, point_on, tangent_on


def build(s):
    s.crown = Vector((0, 0, .05)), Vector((.6, .6, .5))
    s.shade = .5
    for k in range(9):
        a = k * tau / 9 + s.jitter(.25)
        out = direction(a)
        drop = .55 + .45 * ((k * 4) % 9) / 8
        sway = direction(a + 1.57) * s.jitter(.12)
        reach = .4 + .08 * (k % 3)
        vine = [out * .03 + UP * .12, out * .2 + UP * .27, out * reach * .85 + UP * .2, out * reach + UP * .02,
                out * (reach + .03) - UP * drop * .4 + sway * .5, out * (reach + .05) - UP * drop * .75 + sway,
                out * (reach + .04) - UP * drop + sway * 1.3]
        s.tube(vine, [.007, .007, .006, .006, .005, .004, .003], sides=3, channel="leaf", palette=(.55, .8),
               cap=False)
        for i in range(10):
            t = .08 + .9 * i / 9
            at, tangent = point_on(vine, t), tangent_on(vine, t)
            side = tangent.cross(out).normalized() * (1 if i % 2 else -1)
            facing = (out * 1.2 + side * .5 + UP * (.8 if t < .4 else .2)).normalized()
            hang = (side * .8 + tangent * .4 - UP * (.2 if t < .4 else .7) + out * .3).normalized()
            size = .17 - .06 * t
            keep, tone = s.keep(), s.leaf_tone()
            if keep:
                s.card(at, hang, facing, size, size * .82, "heart", segs=(3, 2), fold=.3, curl=.35, tone=tone,
                       light=facing, bend=.5)
            if s.bloom and i % 4 == 2:
                s.flower(at + facing * .02, facing, .035, petals=5, cell="petal", cup=.2, width=.7, segs=(1, 2),
                         heart=.25)
    for k in range(22):
        a = k * GOLDEN
        r = .3 * ((k + .5) / 22) ** .5
        at = direction(a) * r + UP * (.14 + .2 * (1 - r / .3) ** .6)
        keep, tone = s.keep(), s.leaf_tone()
        if keep:
            s.card(at, direction(a, .9 - r * 1.5), UP + direction(a) * .4, .2, .17, "heart", segs=(3, 2), fold=.3,
                   curl=.45, tone=tone, twist=s.jitter(.4))


export_forms(build, "trailing_vine")
