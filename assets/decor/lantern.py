from math import cos, sin, tau

from mathutils import Vector

from kit import Piece, lit, rgb

# A garden lamp post: a dressed stone plinth, a tapered iron post with collars, and a four-sided lamp head whose glass
# the game lights at dusk, under a flared cap with a ring to lift it by.
STONE = rgb(0x9aa0a6)
IRON = rgb(0x3c434d)
EDGE = rgb(0x5a636e)

lamp = Piece(306)
pick = lamp.random

lamp.lathe([(.17, -.01, lit(STONE, .7)), (.175, .02, STONE), (.165, .09, lit(STONE, 1.02)), (.13, .12, lit(STONE, 1.08)),
            (.1, .135, lit(STONE, 1.1))], (0, 0, 0), sides=8, smooth=False)
for k in range(8):
    a = tau * (k + .5) / 8
    lamp.face([Vector((.171 * cos(a), .03, .171 * sin(a))), Vector((.171 * cos(a + .03), .03, .171 * sin(a + .03))),
               Vector((.166 * cos(a + .03), .085, .166 * sin(a + .03))), Vector((.166 * cos(a), .085, .166 * sin(a)))],
              [lit(STONE, .6)] * 4)
lamp.lathe([(.05, .13, IRON), (.05, .17, lit(IRON, 1.15)), (.038, .19, IRON), (.034, 1.3, lit(IRON, 1.1)), (.045, 1.31, EDGE),
            (.045, 1.34, EDGE), (.03, 1.36, IRON)], (0, 0, 0), sides=8)
for y in (.5, .9):
    lamp.band([(.037, y, IRON), (.043, y + .012, EDGE), (.037, y + .024, IRON)], (0, 0, 0), sides=8, smooth=False)

lamp.box((.25, .035, .25), (0, 1.39, 0), IRON, bevel=.008, shade=(.8, 1.1))
lamp.box((.17, .27, .17), (0, 1.54, 0), IRON, part="Lamp")
for x in (-1, 1):
    for z in (-1, 1):
        lamp.box((.026, .29, .026), (x * .095, 1.54, z * .095), EDGE, bevel=.005, shade=(.9, 1.1))
for k in range(4):
    a = tau * k / 4
    out = Vector((cos(a), 0, sin(a)))
    side = Vector((-sin(a), 0, cos(a)))
    lamp.box((.014, .27, .014), out * .088 + Vector((0, 1.54, 0)), IRON)
    lamp.nail(out * .109 + Vector((0, 1.405, 0)) + side * .07, out, .006, EDGE)
lamp.box((.23, .025, .23), (0, 1.69, 0), IRON, bevel=.006)
lamp.lathe([(.17, 1.7, lit(IRON, .9)), (.172, 1.715, EDGE), (.1, 1.765, IRON), (.04, 1.815, lit(IRON, 1.15)), (.03, 1.83, IRON)],
           (0, 0, 0), sides=4, smooth=False)
lamp.tube([(0, 1.83, -.035), (0, 1.875, -.03), (0, 1.89, 0), (0, 1.875, .03), (0, 1.83, .035)], [.008] * 5, EDGE, sides=5,
          flat=Vector((1, 0, 0)))

lamp.export()
