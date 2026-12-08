import sys
from math import sin
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import export_forms, point_on
from kit import UP, direction


def build(s):
    s.channel("detail").tube([Vector((.03, 0, 0)), Vector((.03, 0, 1))], [.012, .012], ((.78, .64, .42), (.82, .68, .45)), 5)
    main = [Vector((sin(i * 1.9) * .025, -.02, i * .19)) for i in range(6)]
    s.stem(main, .022, .01, sides=6)
    s.leaves(main, s.count(22), .18, .12, start=.06)
    for k in range(6):
        at = point_on(main, .3 + .2 * (k % 3)) + direction(k * 2.2, 0) * .06
        if s.bloom and k % 2:
            s.blossom(at, .03)
        if s.fruit and k % 2 == 0:
            s.ball(at, .03)


export_forms(build, fruit=True)
