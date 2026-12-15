from math import cos, pi, sin, tau

from mathutils import Vector

from kit import FLOOR, HONEY, Piece, SAGE, lit

# A tall kitchen stool in honey oak: a round seat dished in its middle with a moulded edge, four splayed turned legs
# wedged through it, stretchers at two heights with the front one worn pale as a footrest, and a round sage seat pad
# with a welted edge, buttoned in its middle and tied on behind.
stool = Piece(447_8)
SEAT = .63
LEG = [(0, .016), (.04, .02), (.3, .023), (.44, .025), (.47, .029), (.5, .025), (.9, .021), (1, .02)]

stool.lathe([(.11, SEAT - .046, lit(HONEY, .76)), (.16, SEAT - .04, lit(HONEY, .86)), (.178, SEAT - .022, HONEY), (.18, SEAT - .007, lit(HONEY, 1.05)),
             (.17, SEAT, lit(HONEY, 1.1)), (.12, SEAT - .006, HONEY), (.0, SEAT - .008, lit(HONEY, .96))], (0, 0, 0), sides=28)

legs = []
for k in range(4):
    a = pi / 4 + k * pi / 2
    out = Vector((cos(a), 0, sin(a)))
    foot, top = out * .205 + Vector((0, FLOOR - .01, 0)), out * .105 + Vector((0, SEAT - .03, 0))
    stool.spindle(foot, top, LEG, HONEY, sides=10)
    stool.nail(out * .105 + Vector((0, SEAT - .005, 0)), (0, 1, 0), .011, lit(HONEY, .58))
    legs.append((foot, top))
for k in range(4):
    share = .3 if k % 2 == 0 else .46
    a, b = (foot.lerp(top, share) for foot, top in (legs[k], legs[(k + 1) % 4]))
    stool.spindle(a, b, [(0, .011), (.2, .014), (.5, .017), (.8, .014), (1, .011)], lit(HONEY, 1.12 if k == 0 else .95))

PAD = SEAT - .004
stool.lathe([(.12, PAD, lit(SAGE, .74)), (.158, PAD + .01, lit(SAGE, .9)), (.166, PAD + .024, SAGE), (.156, PAD + .04, lit(SAGE, 1.05)),
             (.09, PAD + .05, lit(SAGE, 1.1)), (.03, PAD + .048, lit(SAGE, 1.04)), (.0, PAD + .043, lit(SAGE, .92))], (0, 0, 0), sides=24)
stool.piping([(.167 * cos(tau * k / 24), PAD + .024, .167 * sin(tau * k / 24)) for k in range(24)], SAGE, .006)
stool.nail((0, PAD + .044, 0), (0, 1, 0), .009, lit(SAGE, .6))
for side in (-1, 1):
    stool.tube([(side * .1, PAD + .014, -.125), (side * .115, PAD - .02, -.14), (side * .1, PAD - .07, -.128), (side * .108, PAD - .12, -.134)],
               [.006, .006, .005, .004], lit(SAGE, .88), sides=4, flat=Vector((0, 0, 1)))

stool.export()
