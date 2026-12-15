from math import cos, pi, sin, tau

from mathutils import Vector

from kit import BRASS, CREAM, IRON, Piece, WALNUT, lit, rgb, spun

# A schoolhouse clock hanging flat on the wall at z = 0: a round walnut head turned with a stepped bezel, a brass ring
# round an enamel dial with batons for the hours, and a short drop case below it whose window shows the brass
# pendulum. Its hands stand at ten past ten.
clock = Piece(447_5)
Y = 1.9
R = .22
INK = rgb(0x2e2622)
at = Vector((0, Y, 0))

drop = [(-.115, -.08), (.115, -.08), (.115, -.33), (.075, -.375), (-.075, -.375), (-.115, -.33)]
clock.slab(drop, .05, at + Vector((0, 0, .025)), lit(WALNUT, .94), bevel=.008, shade=(.86, 1.02))
clock.box((.14, .13, .004), at + Vector((0, -.29, .051)), lit(WALNUT, .34), spread=0, skip=("-z",))
for x, y, w, h in ((0, -.222, .158, .012), (0, -.358, .158, .012), (-.073, -.29, .012, .13), (.073, -.29, .012, .13)):
    clock.box((w, h, .008), at + Vector((x, y, .054)), BRASS, bevel=.003, spread=.02, part="Gloss", skip=("-z",))
bob = at + Vector((.022, -.318, .056))
clock.tube([at + Vector((.004, -.2, .055)), bob], [.0028, .0028], BRASS, sides=4, part="Gloss", flat=Vector((0, 0, 1)))
clock.roundel([(.027, 0, lit(BRASS, .9)), (.022, .004, lit(BRASS, 1.2)), (.008, .006, BRASS)], bob, sides=14, part="Gloss")

clock.roundel([(R - .012, 0, lit(WALNUT, .8)), (R, .012, WALNUT), (R, .05, lit(WALNUT, 1.06)), (R - .012, .066, lit(WALNUT, 1.16)),
               (R - .026, .07, WALNUT), (R - .034, .06, lit(WALNUT, .84)), (R - .04, .064, lit(WALNUT, 1.1)), (R - .046, .054, lit(WALNUT, .8))],
              at, sides=40, cap=False)
clock.roundel([(R - .044, .054, BRASS), (R - .05, .064, lit(BRASS, 1.25)), (R - .058, .054, lit(BRASS, .9))], at, sides=40, part="Gloss", cap=False)
FACE = R - .056
clock.roundel([(FACE, .05, lit(CREAM, .9)), (FACE - .012, .054, CREAM), (FACE * .4, .055, lit(CREAM, 1.03))], at, sides=40, part="Gloss")
clock.roundel([(FACE - .018, .0555, INK), (FACE - .0215, .0555, INK)], at, sides=40, cap=False)
for hour in range(12):
    a = tau * hour / 12
    long = .04 if hour % 3 == 0 else .024
    clock.box((.012 if hour % 3 == 0 else .007, long, .003), at + Vector((sin(a), cos(a), 0)) * (FACE - .03 - long / 2) + Vector((0, 0, .0565)), INK,
              spun(-a, "Z"), spread=0, skip=("-z",))

for turn, shape, z in ((305, [(-.007, -.022), (.007, -.022), (.004, .04), (.011, .058), (0, .088), (-.011, .058), (-.004, .04)], .059),
                       (60, [(-.0045, -.026), (.0045, -.026), (.003, .09), (.007, .104), (0, .132), (-.007, .104), (-.003, .09)], .063)):
    clock.slab(shape, .003, at + Vector((0, 0, z)), IRON, spun(-turn * pi / 180, "Z"), shade=(1, 1), spread=0)
clock.roundel([(.013, .06, BRASS), (.012, .067, lit(BRASS, 1.2)), (.005, .07, BRASS)], at, sides=12, part="Gloss")

clock.export()
