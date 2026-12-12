import sys
from math import tau
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, UP, direction, export_forms, gray, point_on, tangent_on


def build(s):
    s.crown = Vector((0, 0, .05)), Vector((.6, .6, .5))
    s.shade = .5
    # Runners of very different lengths leave the crown at uneven angles, a few only just reaching over the rim, so
    # the plant spills to one side and another instead of hanging as an even skirt.
    a = s.jitter(3)
    for k in range(11):
        a += tau / 11 * s.rng.uniform(.45, 1.6)
        out = direction(a)
        short = k % 3 == 1
        drop = s.rng.uniform(.12, .3) if short else s.rng.uniform(.45, 1) ** (1.6 if k % 2 else .7)
        sway = direction(a + 1.57) * s.jitter(.3) * drop
        reach = s.rng.uniform(.36, .58)
        arch = s.rng.uniform(.2, .36)
        curl = UP * (.08 if short else 0)
        vine = [out * .03 + UP * .12, out * .2 + UP * arch, out * reach * .85 + UP * (arch - .07), out * reach + UP * .02,
                out * (reach + .03) - UP * drop * .4 + sway * .5, out * (reach + .05) - UP * drop * .75 + sway,
                out * (reach + .04 + (.06 if short else 0)) - UP * drop + sway * 1.3 + curl]
        s.tube(vine, [.007, .007, .006, .006, .005, .004, .003], sides=3, channel="leaf", palette=(.55, .8),
               cap=False)
        count = round(6 + 6 * drop)
        for i in range(count):
            t = .08 + .9 * i / (count - 1)
            at, tangent = point_on(vine, t), tangent_on(vine, t)
            side = tangent.cross(out).normalized() * (1 if i % 2 else -1)
            facing = (out * 1.2 + side * .5 + UP * (.8 if t < .4 else .2)).normalized()
            hang = (side * .8 + tangent * .4 - UP * (.2 if t < .4 else .7) + out * .3).normalized()
            size = (.18 - .06 * t) * s.rng.uniform(.8, 1.15)
            keep, tone = s.keep(), s.leaf_tone()
            if keep:
                s.card(at, hang, facing, size, size * .82, "heart", segs=(3, 2), fold=.3, curl=.35, tone=tone,
                       light=facing, bend=.5)
            if s.bloom and i % 4 == 2:
                s.flower(at + facing * .02, facing, .035, petals=5, cell="petal", cup=.2, width=.7, segs=(1, 2),
                         heart=.25)
    lean = direction(s.jitter(3)) * .07
    for k in range(24):
        a = k * GOLDEN + s.jitter(.3)
        r = .32 * ((k + .5) / 24) ** .5
        at = direction(a) * r + lean * (1 - r / .32) + UP * (.12 + .26 * (1 - r / .32) ** .6 * s.rng.uniform(.6, 1.1))
        keep, tone = s.keep(), s.leaf_tone()
        if keep:
            size = s.rng.uniform(.17, .24)
            s.card(at, direction(a, .9 - r * 1.5), UP + direction(a) * .4, size, size * .85, "heart", segs=(3, 2), fold=.3,
                   curl=.45, tone=tone, twist=s.jitter(.4))


export_forms(build, "trailing_vine")
