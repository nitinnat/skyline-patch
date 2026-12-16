from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import Piece, lit, mix, rgb

# A stone sundial: two dressed steps, a turned column with a moulded capital, and a bronze dial plate set into its top,
# its hours cut round a ring and its gnomon standing up towards the north (-z) so its shadow tells the time: the
# `Dial` the game turns and stretches with the sun, a thin wedge a unit long towards +z from the gnomon's foot. The
# plate has gone brown with a green bloom of verdigris in the hour cuts; moss creeps along the lower step.
STONE = rgb(0xa39a88)
PALE = rgb(0xb4ab98)
BRONZE = rgb(0x8a6a42)
GREEN = rgb(0x6f9a82)
CUT = rgb(0x4a3a26)
MOSS = rgb(0x5a6a3c)
TOP, GNOMON, RADIUS = .7565, .15, .155

dial = Piece(332)

dial.board((.52, .08, .52), (0, .04, 0), STONE, bevel=.016, wobble=.004, shade=(.78, 1))
dial.board((.4, .06, .4), (0, .11, 0), PALE, bevel=.014, wobble=.004, shade=(.85, 1.04))
column = [(.13, .14), (.12, .18), (.094, .22), (.086, .3), (.086, .46), (.09, .52), (.1, .6), (.11, .625), (.13, .66), (.15, .695),
          (.2, .7), (.2, .735), (.19, .7425)]
dial.lathe([(r, y, mix(lit(STONE, .85), PALE, min(1, y / .7))) for r, y in column], (0, 0, 0), sides=16)
for k in range(8):
    a = tau * (k + .5) / 8
    dial.tube([Vector((.089 * cos(a), .3, .089 * sin(a))), Vector((.089 * cos(a), .46, .089 * sin(a)))], [.008, .008], lit(STONE, .8), sides=3)

# The plate: a disc rimmed with a raised ring, twelve hour cuts with the quarters longer, and a pierced gnomon.
dial.lathe([(.172, .7425, lit(BRONZE, .8)), (.172, TOP - .002, BRONZE), (.163, TOP, lit(BRONZE, 1.08)), (.001, TOP, mix(BRONZE, GREEN, .12))],
           (0, 0, 0), sides=24)
dial.band([(.162, TOP, BRONZE), (.166, TOP + .006, lit(BRONZE, 1.2)), (.171, TOP, lit(BRONZE, .9))], (0, 0, 0), sides=24)
for k in range(12):
    a = tau * k / 12
    long = .034 if k % 3 == 0 else .02
    along, across = Vector((sin(a), 0, cos(a))), Vector((cos(a), 0, -sin(a))) * .004
    inner = along * (.142 - long) + Vector((0, TOP + .001, 0))
    outer = along * .142 + Vector((0, TOP + .001, 0))
    dial.face([inner + across, inner - across, outer - across, outer + across], [mix(CUT, GREEN, .35)] * 4, weather=False)
blade = [(-.11, 0), (.11, 0), (.11, GNOMON), (.085, GNOMON), (-.1, .012)]
dial.slab(blade, .012, (0, TOP, 0), lit(BRONZE, 1.05), Matrix.Rotation(pi / 2, 4, "Y"), bevel=.002, shade=(.85, 1.15))
dial.surface([Vector((.032, TOP + .001, 0)), Vector((-.032, TOP + .001, 0)), Vector((0, TOP + .001, 1))], [(0, 1, 2)], [lit(BRONZE, .5)] * 3, "Dial",
             weather=False)

# Moss along the lower step, and two tufts at its corners.
for x, z, size in ((.22, .2, .04), (-.2, .14, .03), (-.21, -.22, .035)):
    dial.blob((x, .082, z), (size * 1.4, size * .35, size), MOSS, sides=6, rings=2, lumps=.25)

dial.export()
