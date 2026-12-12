import sys
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, UP, direction, export_forms, gray, point_on, tangent_on


def blades(s, count, scale, flop=0):
    for k in range(count):
        a = k * GOLDEN
        inner = 1 - k / (count - 1)
        lift = .9 + 3.2 * inner ** 1.2 + s.jitter(.4) - flop
        length = (.75 + .4 * inner) * scale * s.rng.uniform(.85, 1.1)
        keep, tone = s.keep(max(s.leafiness, .6)), s.leaf_tone()
        if keep:
            s.card(direction(a) * (.045 * (1 - inner)), direction(a, lift), UP, length, .045 * scale, "grass",
                   segs=(6, 1), fold=0, curl=.7 + 1.1 * (1 - inner) + flop, twist=s.jitter(1.2),
                   tone=tuple(c * .88 for c in tone), bend=.45)


def build(s):
    s.crown = Vector((0, 0, .3)), Vector((.55, .55, .6))
    blades(s, 90, 1, .6 if s.stage == "dormant" else 0)
    if not s.bloom:
        return
    for k in range(6):
        a = k * GOLDEN * 3
        top = direction(a) * .18 + UP * (1.05 + .12 * (k % 3))
        stalk = [direction(a) * .02, direction(a) * .07 + UP * .6, top]
        s.tube(stalk, [.006, .004, .003], sides=3, channel="leaf", palette=(.7, .95), cap=False)
        heading = (tangent_on(stalk, 1) + direction(a, .1) * .3).normalized()
        for turn in (0, 1.57):
            s.card(top - heading * .02, heading, direction(a + turn), .24, .07, "plume", segs=(3, 1), fold=0,
                   curl=.4, tone=gray(.95), channel="flower", bend=.4, light=direction(a, .6))


def seedling(s):
    s.crown = Vector((0, 0, .3)), Vector((.55, .55, .6))
    blades(s, 12, 1.15)


export_forms(build, "grass_tuft", seedling=seedling)
