from math import cos, pi, sin, tau

from mathutils import Vector

from kit import FLOOR, MUSTARD, OATMEAL, Piece, RUST, SAGE, UP, WALNUT, lit, spun

# A two-seat sofa in oatmeal linen, the reading armchair's own make: a sprung seat deck on six turned walnut feet,
# rolled arms with scrolled fronts and welted seams, two welted back cushions and two loose seat cushions piped at
# both edges, a buttoned rust scatter cushion and a mustard one, and a sage throw folded over one arm.
sofa = Piece(447_2)
DEEP = lit(OATMEAL, .84)
ARM = .86

for x in (-.84, 0, .84):
    for z in (-.31, .31):
        sofa.lathe([(.022, FLOOR - .005, WALNUT), (.026, FLOOR + .03, lit(WALNUT, 1.1)), (.034, FLOOR + .07, WALNUT), (.03, FLOOR + .1, lit(WALNUT, .9)),
                    (.038, FLOOR + .115, WALNUT)], (x, 0, z), sides=10, part="Gloss")
sofa.cushion((1.84, .2, .8), (0, .26, 0), DEEP, round=.04, puff=.0)

for side in (-1, 1):
    x = side * ARM
    sofa.cushion((.15, .36, .78), (x, .43, .0), OATMEAL, round=.05, puff=.0)
    roll = [(x + side * .012, .62, .39), (x + side * .012, .625, 0), (x + side * .01, .62, -.37)]
    sofa.tube(roll, [.088, .09, .086], OATMEAL, sides=14, flat=UP)
    face = Vector((x + side * .012, .6, .395))
    sofa.disc(face, (0, 0, 1), .082, lit(OATMEAL, 1.05), sides=14)
    sofa.piping([face + Vector((.084 * cos(tau * k / 16), .084 * sin(tau * k / 16), .002)) for k in range(16)], lit(OATMEAL, .9), .008,
                flat=Vector((0, 0, 1)))
    sofa.cushion((.15, .34, .03), (x, .43, .392), lit(OATMEAL, 1.02), round=.012, puff=0)

lean = spun(-.16, "X")
sofa.cushion((1.76, .62, .2), (0, .66, -.31), OATMEAL, lean, round=.07, puff=.0)
back, upright = (.76, .14, .5), lean @ spun(pi / 2, "X")
seat = (.78, .13, .62)
for x in (-.39, .39):
    sofa.cushion(back, (x, .72, -.21), lit(OATMEAL, 1.04), upright, round=.05, puff=.025)
    sofa.seam(back, (x, .72, -.21), .066, lit(OATMEAL, .92), upright, inset=.03)
    sofa.cushion(seat, (x * 1.013, .43, .07), lit(OATMEAL, 1.06), round=.04, puff=.022)
    for y in (.495, .366):
        sofa.seam(seat, (x * 1.013, 0, .07), y, lit(OATMEAL, .92), inset=.004)

tilt = spun(.3, "Y") @ spun(-.18, "Z") @ spun(pi / 2 - .35, "X")
sofa.cushion((.34, .1, .32), (-.58, .68, -.06), RUST, tilt, round=.045, puff=.03)
for k in range(4):
    a = pi / 4 + k * pi / 2
    sofa.nail(Vector((-.58, .68, -.06)) + tilt.to_3x3() @ Vector((.07 * cos(a), .056, .07 * sin(a))), tilt.to_3x3() @ UP, .008, lit(RUST, .6))
sofa.cushion((.28, .09, .27), (.2, .65, -.04), MUSTARD, spun(-.2, "Y") @ spun(.12, "Z") @ spun(pi / 2 - .4, "X"), round=.04, puff=.03)

# The throw folds over the right arm's roll: in from the seat, over the top and down the outside, with a fringe at
# its outer edge.
throw = lit(SAGE, 1.02)
roll, r = Vector((ARM + .012, .62)), .1
path = [Vector((roll.x - .112, .47)), Vector((roll.x - .105, .56))] + [roll + r * Vector((-cos(a), sin(a))) for a in (.35, .9, 1.45, 2.0, 2.55, 3.0)] + \
       [Vector((roll.x + .103, .5)), Vector((roll.x + .101, .36))]
z0, z1 = -.22, .2
sofa.throw(path, roll, z0, z1, throw)
for k in range(12):
    z = z0 + .015 + k * (z1 - z0 - .03) / 11
    sofa.box((.006, .05, .008), (roll.x + .102, .315, z), lit(throw, .85), spread=.04)

sofa.export()
