from mathutils import Matrix, Vector

from kit import Piece, lit, rgb

# The stake a trial bed carries: a split cedar stake pushed into the soil, a painted plank tied to it with twine, and on
# the plank a seedling and a row of tick marks, the farm's mark for a bed where plants are tried out.
STAKE = rgb(0x9a6a44)
PLANK = rgb(0xf2e6cc)
BAND = rgb(0x8a55cf)
SEEDLING = rgb(0x4f8f3e)
INK = rgb(0x4a3526)
TWINE = rgb(0xc9ad78)

stake = Piece(572)
pick = stake.random

stake.board((.07, .98, .06), (0, .43, 0), STAKE, bevel=.012, skip=("-y",), wobble=.01, shade=(.6, 1.04))
stake.lathe([(.05, -.06, lit(STAKE, .7)), (.045, -.03, STAKE), (.004, -.11, lit(STAKE, .6))], (0, 0, 0), sides=4, smooth=False)

tilt = Matrix.Rotation(pick.uniform(-.04, .04), 4, "Z")
at = Vector((0, .74, .045))
plank = [(-.21, -.12), (.21, -.12), (.22, .11), (-.2, .125)]
stake.slab(plank, .03, at, PLANK, tilt, bevel=.008, shade=(.86, 1.06))
stake.slab([(-.21, .07), (.215, .07), (.22, .11), (-.2, .125)], .034, at, BAND, tilt, shade=(.9, 1.05))

front = .018
def paint(points, color):
    stake.face([tilt @ Vector((x, y, front)) + at for x, y in points], [lit(color, pick.uniform(.92, 1.12)) for _ in points])

paint([(-.135, -.09), (-.125, -.09), (-.125, .02), (-.135, .02)], SEEDLING)
for side in (1, -1):
    paint([(-.13, .0), (-.13 + .07 * side, .045), (-.13 + .085 * side, .03), (-.13 + .05 * side, -.005)][:: side], SEEDLING)
paint([(-.19, -.1), (-.07, -.1), (-.07, -.085), (-.19, -.085)], INK)
for k in range(4):
    x = -.02 + k * .055
    paint([(x, -.06), (x + .012, -.06), (x + .022, .02), (x + .01, .02)], INK)
paint([(-.03, -.085), (.19, -.085), (.19, -.072), (-.03, -.072)], INK)

for y in (.66, .82):
    stake.band([(.044, y - .012, TWINE), (.047, y, lit(TWINE, 1.1)), (.044, y + .012, TWINE)], (0, 0, 0), sides=8)

stake.export()
