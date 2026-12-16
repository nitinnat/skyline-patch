from math import cos, sin, tau

from mathutils import Vector

from kit import Piece, lit, mix, rgb

# A cast-iron garden lamp post on a dressed stone plinth: a fluted base, a tapering column with moulded collars and a
# ladder bar across it, and a four-sided lantern head whose glass the game lights at dusk, framed by corner struts
# under a flared roof with a finial. Moss creeps up the plinth on its shady side.
STONE = rgb(0xa59d90)
IRON = rgb(0x2e3236)
EDGE = rgb(0x4a5058)
MOSS = rgb(0x6b7d45)
GLASS = rgb(0xf3e6c4)

lamp = Piece(331)
pick = lamp.random

lamp.lathe([(.2, 0, lit(STONE, .62)), (.2, .055, STONE), (.185, .07, lit(STONE, 1.08)), (.17, .08, lit(STONE, 1.12))], (0, 0, 0), sides=8,
           smooth=False)
for k in range(3):
    a = 2.2 + .35 * k
    lamp.face([Vector((.197 * cos(a), .004, .197 * sin(a))), Vector((.197 * cos(a + .28), .004, .197 * sin(a + .28))),
               Vector((.196 * cos(a + .2), .03 + .02 * pick.random(), .196 * sin(a + .2)))], [mix(STONE, MOSS, .7)] * 3, weather=False)

lamp.lathe([(.125, .08, lit(IRON, .8)), (.125, .115, IRON), (.1, .13, lit(IRON, 1.15)), (.088, .16, IRON), (.07, .3, lit(IRON, 1.05)),
            (.06, .33, lit(IRON, 1.2)), (.05, .36, IRON)], (0, 0, 0), sides=8, smooth=False)
for k in range(8):
    a = tau * k / 8
    lamp.tube([Vector((.118 * cos(a), .13, .118 * sin(a))), Vector((.078 * cos(a), .28, .078 * sin(a)))], [.011, .008], EDGE, sides=3,
              flat=Vector((-sin(a), 0, cos(a))))
lamp.lathe([(.038, .36, IRON), (.031, 2.1, lit(IRON, 1.1))], (0, 0, 0), sides=8)
for y in (.4, 2.08):
    lamp.band([(.04, y - .02, IRON), (.052, y - .01, EDGE), (.052, y + .008, lit(EDGE, 1.15)), (.036, y + .02, IRON)], (0, 0, 0), sides=8,
              smooth=False)

# The ladder bar a lamplighter leans a ladder on, with a ball at each end.
lamp.tube([(-.17, 1.86, 0), (.17, 1.86, 0)], [.012, .012], IRON, sides=6, flat=Vector((0, 1, 0)))
for x in (-.18, .18):
    lamp.blob((x, 1.86, 0), (.02, .02, .02), lit(IRON, 1.15), sides=6, rings=2, lumps=0)
for side in (-1, 1):
    lamp.tube([(side * .02, 1.82, 0), (side * .08, 1.85, 0)], [.008, .006], IRON, sides=4, flat=Vector((0, 0, 1)))

# The lantern head: a seat, the glass widening upwards, corner struts, a rim and a flared pyramid roof with a finial.
lamp.lathe([(.045, 2.11, IRON), (.075, 2.13, lit(IRON, 1.1)), (.07, 2.15, IRON)], (0, 0, 0), sides=4, smooth=False)
lamp.lathe([(.085, 2.15, GLASS), (.12, 2.41, GLASS)], (0, 0, 0), sides=4, part="Light", smooth=False, weather=False)
for k in range(4):
    a = tau * (k + .5) / 4
    lamp.tube([Vector((.088 * cos(a), 2.14, .088 * sin(a))), Vector((.124 * cos(a), 2.42, .124 * sin(a)))], [.009, .009], EDGE, sides=4,
              flat=Vector((0, 0, 1)) if k % 2 else Vector((1, 0, 0)))
lamp.lathe([(.13, 2.41, lit(IRON, .9)), (.135, 2.425, EDGE), (.13, 2.44, IRON)], (0, 0, 0), sides=4, smooth=False)
lamp.lathe([(.17, 2.44, lit(IRON, .85)), (.165, 2.455, EDGE), (.07, 2.52, IRON), (.025, 2.55, lit(IRON, 1.15))], (0, 0, 0), sides=4,
           smooth=False)
lamp.lathe([(.022, 2.55, IRON), (.028, 2.565, lit(EDGE, 1.2)), (.014, 2.585, IRON), (.001, 2.6, lit(EDGE, 1.3))], (0, 0, 0), sides=6)

lamp.export()
