from math import pi

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb

# A post with two arrow boards nailed to it, their painted marks worn by the weather, pointing two ways along the path.
POST = rgb(0x8e6240)
BOARDS = (rgb(0xd9b98a), rgb(0xcfae7c))
INK = rgb(0x4a3526)
ARROW = [(-.3, -.075), (.2, -.075), (.32, 0), (.2, .075), (-.3, .075)]

sign = Piece(304)
pick = sign.random

sign.board((.1, 1.26, .1), (0, .63, 0), POST, bevel=.016, skip=("-y",), wobble=.008, shade=(.62, 1.05))
sign.lathe([(.075, 1.26, lit(POST, .9)), (.072, 1.285, POST), (.008, 1.33, lit(POST, 1.12))], (0, 0, 0), sides=4, smooth=False)

for y, x, turn, color in ((1.1, .12, .25, BOARDS[0]), (.86, -.1, -.5 + pi, BOARDS[1])):
    spin = Matrix.Rotation(turn, 4, "Y")
    at = Vector((x, y, 0))
    sign.slab(ARROW, .036, at, color, spin, bevel=.01, shade=(.82, 1.08))
    for face in (1, -1):
        out = spin @ Vector((0, 0, face))
        for k, (x0, x1) in enumerate(((-.2, -.11), (-.07, .05), (.08, .15))):
            a, b = (x0, x1) if face > 0 else (-x1, -x0)
            lift = .01 * (k % 2)
            corners = [spin @ Vector((a, -.018 + lift, face * .0195)) + at, spin @ Vector((b, -.018 + lift, face * .0195)) + at,
                       spin @ Vector((b, .014 + lift, face * .0195)) + at, spin @ Vector((a, .014 + lift, face * .0195)) + at]
            if face < 0:
                corners.reverse()
            sign.face(corners, [lit(INK, pick.uniform(.9, 1.2)) for _ in corners])
        for dy in (-.035, .035):
            sign.nail(spin @ Vector((-.12, dy, face * .019)) + at, out, .008, IRON)

for k in range(6):
    a = k * 1.05 + pick.uniform(-.3, .3)
    foot = Vector((.06 * (1 if k % 2 else -1), 0, .05 * (1 if k < 3 else -1)))
    tip = foot + Vector((.03 * (1 if k % 2 else -1), pick.uniform(.07, .11), pick.uniform(-.02, .02)))
    across = Vector((0, 0, .008)) if k % 2 else Vector((.008, 0, 0))
    green = rgb(0x5b8a3c)
    sign.face([foot - across, foot + across, tip], [lit(green, .6), lit(green, .6), lit(green, 1.2)])

sign.export()
