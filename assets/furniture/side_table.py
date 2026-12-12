from math import cos, sin, tau

from mathutils import Vector

from kit import BOOKS, BRASS, CREAM, FLOOR, OAK, Piece, lit, rgb, spun

# A round tripod table: an oak top with a moulded edge on a turned pedestal, three legs sweeping out to brass-capped
# feet, and on it two books and a mug.
table = Piece(408_2)
TOP = .6

table.lathe([(.2, TOP - .03, lit(OAK, .78)), (.255, TOP - .028, lit(OAK, .85)), (.272, TOP - .016, OAK), (.274, TOP - .004, lit(OAK, 1.05)),
             (.266, TOP + .004, lit(OAK, 1.1)), (.25, TOP + .006, lit(OAK, 1.12)), (.0, TOP + .006, lit(OAK, 1.12))], (0, 0, 0), sides=28)
table.lathe([(.11, TOP - .07, lit(OAK, .8)), (.13, TOP - .045, OAK), (.13, TOP - .03, lit(OAK, .9))], (0, 0, 0), sides=16)
table.turned([(.02, .13), (.05, .15), (.064, .19), (.058, .23), (.034, .27), (.03, .3), (.045, .36), (.052, .38), (.04, .4), (.03, .45), (.028, .5),
              (.042, .53), (.07, TOP - .07)], 0, 0, OAK, sides=12)
for k in range(3):
    a = tau * k / 3 + .5
    out = Vector((cos(a), 0, sin(a)))
    path = [Vector((0, .22, 0)) + out * .03, Vector((0, .19, 0)) + out * .08, Vector((0, .13, 0)) + out * .15, Vector((0, .085, 0)) + out * .22,
            Vector((0, FLOOR + .02, 0)) + out * .27]
    table.tube(path, [.028, .026, .021, .017, .014], OAK, sides=7, flat=out.cross(Vector((0, 1, 0))))
    foot = Vector((0, 0, 0)) + out * .272
    table.lathe([(.017, FLOOR - .005, BRASS), (.019, FLOOR + .006, lit(BRASS, 1.2)), (.014, FLOOR + .022, BRASS)], foot, sides=8, part="Gloss")

for k, (w, d, color, turn) in enumerate(((.24, .17, BOOKS[1], .2), (.21, .15, BOOKS[2], -.08))):
    at = Vector((-.06, TOP + .006 + .016 + k * .032, .01))
    table.box((w, .03, d), at, color, spun(turn), bevel=.004, spread=0)
    table.box((w - .012, .024, d - .006), at + Vector((.004, 0, .004)), rgb(0xefe6d2), spun(turn), spread=0)
table.lathe([(.03, TOP + .006, lit(CREAM, .85)), (.036, TOP + .012, CREAM), (.04, TOP + .09, lit(CREAM, 1.05)), (.034, TOP + .092, CREAM),
             (.032, TOP + .02, rgb(0x5a3a26))], (.13, 0, .07), sides=14, part="Gloss")
table.tube([(.168, TOP + .075, .07), (.19, TOP + .07, .07), (.195, TOP + .045, .07), (.168, TOP + .03, .07)], [.007] * 4, CREAM, sides=5,
           part="Gloss", flat=Vector((0, 0, 1)))

table.export()
