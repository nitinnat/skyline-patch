from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb

# Three lanterns of different heights grouped on a flat stone: two of black iron and one of honey-coloured timber,
# each a square cage of glass under a pyramid roof with a ring to carry it by. The glass is the `Lantern` the game
# lights at dusk, and the group casts a pool of warm light round it.
HONEY = rgb(0xb88a5a)
STONE = rgb(0xa59d8c)
MOSS = rgb(0x5a6a3c)

trio = Piece(333)
pick = trio.random

outline = [(.36 * cos(a) * pick.uniform(.93, 1.04), .3 * sin(a) * pick.uniform(.93, 1.04)) for a in (tau * k / 11 for k in range(11))]
trio.slab(outline, .05, (0, .025, 0), STONE, Matrix.Rotation(pi / 2, 4, "X"), bevel=.012, shade=(.75, 1.05))


# A lantern `h` tall at (x, z) turned by `turn`: a stepped base, four corner posts round the glass, a rail at its
# a rim and a pyramid roof with a finial and a carrying ring.
def lantern(x, z, h, turn, frame):
    spin = Matrix.Rotation(turn, 4, "Y")
    at = Vector((x, .05, z))
    w, glass = h * .42, h * .6

    def put(p):
        return at + spin @ Vector(p)

    trio.board((w * 1.08, h * .06, w * 1.08), put((0, h * .03, 0)), frame, spin, bevel=h * .012, wobble=.004)
    trio.box((w * .84, glass, w * .84), put((0, h * .06 + glass / 2, 0)), (1, 1, 1), spin, skip=("-y", "+y"), part="Lantern", weather=False)
    for sx in (-1, 1):
        for sz in (-1, 1):
            trio.board((h * .045, glass, h * .045), put((sx * w * .44, h * .06 + glass / 2, sz * w * .44)), frame, spin, bevel=0, skip=("-y", "+y"),
                       wobble=.003)
    rim = h * .06 + glass
    trio.board((w * 1.04, h * .045, w * 1.04), put((0, rim + h * .022, 0)), lit(frame, 1.05), spin, bevel=h * .012, wobble=.003)
    trio.band([(w * .66, 0, frame), (w * .14, h * .15, lit(frame, 1.15)), (w * .05, h * .19, frame), (w * .07, h * .21, lit(frame, 1.2)),
               (.001, h * .23, frame)], put((0, rim + h * .045, 0)), sides=4, cap=True, smooth=False, phase=.5 - 2 * turn / pi)
    top = put((0, rim + h * .29, 0))
    ring = [top + spin @ Vector((h * .07 * sin(a), h * .07 * cos(a), 0)) for a in (tau * k / 8 for k in range(9))]
    trio.tube(ring, [h * .012] * 9, IRON, sides=4, flat=spin @ Vector((0, 0, 1)))


lantern(-.1, -.08, .6, .3, IRON)
lantern(.17, 0, .44, -.4, HONEY)
lantern(-.04, .2, .3, .9, IRON)

trio.blob((.26, .055, .2), (.05, .016, .04), MOSS, sides=6, rings=2, lumps=.25)
trio.blob((-.27, .055, -.12), (.04, .014, .035), MOSS, sides=6, rings=2, lumps=.25)

trio.export()
