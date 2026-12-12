import sys
from math import pi
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, UP, direction, export_forms, gray, point_on, tangent_on


def rosette(s, count, size):
    for k in range(count):
        inner = k / (count - 1)
        a = k * GOLDEN
        length = size * (.55 - .36 * inner)
        lift = .12 + 1.25 * inner ** 1.3
        if s.stage == "dormant":
            lift -= .1 * (1 - inner)
        base = direction(a) * (size * .05 * (1 - inner)) + UP * (size * (.04 + .16 * inner))
        heading = direction(a, lift)
        tone = gray(s.rng.uniform(.95, 1.1) * (.93 + .07 * inner))
        s.fleshy(base, heading, UP - heading * .3, length, length * (.34 - .06 * inner), length * .24, tone=tone,
                 rise=.12 + .25 * inner, sides=6, rings=5)


def build(s):
    s.crown = Vector((0, 0, -.2)), Vector((.6, .6, .7))
    s.shade = .55
    rosette(s, 34 if s.stage != "dormant" else 28, 1)
    if not s.bloom:
        return
    stalk = [Vector((.05, 0, .25)), Vector((.16, .02, .7)), Vector((.3, .05, 1)), Vector((.42, .08, 1.06))]
    s.tube(stalk, [.014, .011, .008, .006], sides=5, channel="leaf", palette=(.6, .9))
    for t in (.3, .55):
        at = point_on(stalk, t)
        s.card(at, (tangent_on(stalk, t) + direction(t * 9, -.3)).normalized(), UP, .06, .03, "lance",
               segs=(2, 2), fold=.4, curl=.3, tone=gray(.95))
    for j in range(7):
        t = .62 + .38 * j / 6
        at = point_on(stalk, t)
        hang = (direction(j * 2.2, -2.5) + tangent_on(stalk, t) * .3).normalized()
        s.tube([at, at + hang * .03], [.0025, .002], sides=3, channel="leaf", palette=(.6, .9), cap=False)
        s.bud(at + hang * .025, hang, .05, .014, sides=6, tone=(.65, 1))


def seedling(s):
    s.crown = Vector((0, 0, -.2)), Vector((.6, .6, .7))
    rosette(s, 13, 1.6)


export_forms(build, "rosette_succulent", seedling=seedling)
