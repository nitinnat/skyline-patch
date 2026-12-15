from math import cos, pi, sin, tau

from mathutils import Vector

from kit import CREAM, FLOOR, MUSTARD, UP, Piece, WALNUT, lit, rgb, spun

# A deep reading armchair in rust wool: a sprung seat deck on turned walnut feet, rolled arms with scrolled fronts and
# welted seams, a buttoned back cushion, a loose seat cushion piped at both edges, a cream scatter cushion and a
# mustard throw folded over one arm.
chair = Piece(408_5)
WOOL = rgb(0xb0603f)
DEEP = lit(WOOL, .82)

for x in (-.34, .34):
    for z in (-.3, .3):
        chair.lathe([(.022, FLOOR - .005, WALNUT), (.026, FLOOR + .03, lit(WALNUT, 1.1)), (.034, FLOOR + .07, WALNUT), (.03, FLOOR + .1, lit(WALNUT, .9)),
                     (.038, FLOOR + .115, WALNUT)], (x, 0, z), sides=10, part="Gloss")
chair.cushion((.84, .2, .78), (0, .26, 0), DEEP, round=.04, puff=.0)

for side in (-1, 1):
    x = side * .355
    chair.cushion((.15, .36, .76), (x, .43, .0), WOOL, round=.05, puff=.0)
    roll = [(x + side * .012, .62, .38), (x + side * .012, .625, 0), (x + side * .01, .62, -.36)]
    chair.tube(roll, [.088, .09, .086], WOOL, sides=14, flat=UP)
    face = Vector((x + side * .012, .6, .385))
    chair.disc(face, (0, 0, 1), .082, lit(WOOL, 1.05), sides=14)
    chair.piping([face + Vector((.084 * cos(tau * k / 16), .084 * sin(tau * k / 16), .002)) for k in range(16)], lit(WOOL, .95), .008,
                 flat=Vector((0, 0, 1)))
    chair.cushion((.15, .34, .03), (x, .43, .382), lit(WOOL, 1.02), round=.012, puff=0)

lean = spun(-.16, "X")
chair.cushion((.76, .62, .2), (0, .66, -.3), WOOL, lean, round=.07, puff=.0)
chair.cushion((.6, .14, .5), Vector((0, .72, -.2)), lit(WOOL, 1.04), lean @ spun(pi / 2, "X"), round=.05, puff=.025)
for k in range(6):
    u, v = (k % 3 - 1) * .17, (k // 3 - .5) * .2
    chair.nail(Vector((0, .72, -.2)) + lean.to_3x3() @ Vector((u, v, .085)), lean.to_3x3() @ Vector((0, 0, 1)), .009, lit(WOOL, .6))

seat = (.56, .13, .62)
chair.cushion(seat, (0, .43, .07), lit(WOOL, 1.06), round=.04, puff=.022)
for y in (.495, .366):
    chair.seam(seat, (0, 0, .07), y, WOOL, inset=.004)

chair.cushion((.32, .1, .3), (.12, .67, -.07), CREAM, spun(-.25, "Y") @ spun(.2, "Z") @ spun(pi / 2 - .35, "X"), round=.045, puff=.03)

# The throw folds over the left arm's roll: in from the seat, over the top and down the outside, rippled along its
# length, with a fringe at its outer edge.
throw = lit(MUSTARD, 1.02)
roll, r = Vector((-.367, .62)), .1
path = [Vector((-.255, .47)), Vector((-.262, .56))] + [roll + r * Vector((cos(a), sin(a))) for a in (.35, .9, 1.45, 2.0, 2.55, 3.0)] + \
       [Vector((-.47, .5)), Vector((-.468, .36))]
z0, z1 = -.2, .24
chair.throw(path, roll, z0, z1, throw)
for k in range(12):
    z = z0 + .015 + k * (z1 - z0 - .03) / 11
    chair.box((.006, .05, .008), (-.469, .315, z), lit(throw, .85), spread=.04)

chair.export()
