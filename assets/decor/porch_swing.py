from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb

# A porch swing hung from an A-frame: two pairs of cedar legs on stone pads meet under a crossbeam, braced by a rail
# along each side. From eye bolts in the beam, ropes run down to the front and back of a slatted bench with a raked
# back and arms, a cushion on its seat, two pillows against its back and a folded throw. Everything below the eyes is
# the `Rock` the game sets swinging to and fro.
FRAME = rgb(0xa77a4c)
SLAT = rgb(0xb88a5a)
STONE = rgb(0xa39a88)
ROPE = rgb(0xd8c49a)
CUSHION = rgb(0xdccfb4)
PILLOWS = (rgb(0x86a08a), rgb(0xc98b6b))
THROW = rgb(0xc9bda2)
TOP, SEAT = 1.92, .5

swing = Piece(373)

for side in (-1, 1):
    x = side * .93
    for z in (-.42, .42):
        swing.box((.13, .04, .13), (x, .02, z), STONE, bevel=.012, skip=("-y",), shade=(.78, 1.05))
        swing.beam((x, .02, z), (x, TOP - .02, z * .04), (.075, .075), FRAME, wobble=.004, shade=(.8, 1.05))
    swing.board((.06, .07, .62), (x, .62, 0), FRAME, bevel=.015, wobble=.004)
    swing.board((.06, .18, .22), (x, TOP - .16, 0), FRAME, bevel=.015, wobble=.004)
    for z in (-.2, .2):
        swing.nail((x + side * .031, .62, z), (side, 0, 0), .01)
swing.board((2.04, .1, .1), (0, TOP + .03, 0), FRAME, bevel=.02, wobble=.003, shade=(.8, 1.06))

# The bench, its ropes and its soft things, all hanging from the eyes in the beam.
for side in (-1, 1):
    x = side * .62
    eye = Vector((side * .66, TOP - .02, 0))
    swing.lathe([(.016, 0, IRON), (.016, .01, lit(IRON, 1.2)), (.004, .03, IRON)], eye - Vector((0, .02, 0)), sides=6, part="Rock", smooth=False)
    swing.board((.05, .05, .5), (x, SEAT - .035, 0), FRAME, bevel=.012, wobble=.003, part="Rock")
    swing.beam((x, SEAT - .02, -.22), (x, SEAT + .48, -.32), (.05, .05), FRAME, wobble=.003, part="Rock")
    swing.board((.07, .03, .46), (x, SEAT + .22, -.01), SLAT, bevel=.01, wobble=.003, part="Rock")
    swing.board((.04, .22, .04), (x, SEAT + .11, .19), FRAME, bevel=.008, wobble=.003, part="Rock")
    for end in (Vector((x, SEAT + .24, .18)), Vector((x, SEAT + .44, -.3))):
        swing.tube([eye - Vector((0, .02, 0)), end], [.009, .009], ROPE, sides=5, part="Rock", flat=Vector((1, 0, 0)))
        swing.lathe([(.016, -.02, lit(ROPE, .9)), (.018, 0, ROPE), (.016, .02, lit(ROPE, .9))], end, sides=5, part="Rock")
for k in range(5):
    swing.board((1.24, .024, .085), (0, SEAT, .19 - k * .095), SLAT, bevel=.006, wobble=.006, part="Rock")
for k in range(9):
    x = -.52 + k * .13
    swing.beam((x, SEAT + .03, -.22), (x, SEAT + .45, -.31), (.085, .02), SLAT, wobble=.006, part="Rock")
swing.board((1.22, .07, .022), (0, SEAT + .43, -.305), FRAME, Matrix.Rotation(-.21, 4, "X"), bevel=.008, wobble=.003, part="Rock")

swing.box((1.16, .06, .42), (0, SEAT + .045, 0), CUSHION, bevel=.026, shade=(.84, 1.04), part="Rock")
for k in range(6):
    swing.nail((-.48 + k * .19, SEAT + .076, .03 * (k % 2)), (0, 1, 0), .008, lit(CUSHION, .8))
for (x, turn), color in zip(((-.38, .12), (.4, -.1)), PILLOWS):
    spin = Matrix.Rotation(turn, 4, "Y") @ Matrix.Rotation(-.25, 4, "X") @ Matrix.Rotation(turn * .5, 4, "Z")
    swing.box((.3, .28, .09), (x, SEAT + .24, -.17), color, spin, bevel=.04, shade=(.82, 1.04), part="Rock")
swing.box((.34, .05, .36), (.08, SEAT + .1, .02), THROW, Matrix.Rotation(.15, 4, "Y"), bevel=.018, shade=(.85, 1.03), part="Rock")
for k in range(4):
    swing.box((.33, .006, .012), (.08, SEAT + .126, -.12 + k * .09), lit(THROW, .8), Matrix.Rotation(.15, 4, "Y"), part="Rock")

swing.export()
