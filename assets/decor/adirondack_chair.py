from math import atan2, cos, pi, sin

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb

# An Adirondack chair in sage paint facing the camera: a low seat of slats sloping back between two stringers, a fan of
# round-topped back slats leaning well back, wide flat arms with rounded fronts on brackets, and a mug of tea on the
# right arm.
PAINT = rgb(0x8aa38c)
SHADE = rgb(0x7c957f)
CREAM = rgb(0xefe6d2)
GLAZE = rgb(0x3f6b8a)
TEA = rgb(0x6a4228)
LEAN = .36

chair = Piece(320)
pick = chair.random


# A board `width` across and `thick` deep from `a` to `b`, which lie in a plane of constant x.
def strut(a, b, width, thick, color, **look):
    a, b = Vector(a), Vector(b)
    d = b - a
    chair.board((thick, d.length, width), (a + b) / 2, color, Matrix.Rotation(atan2(d.z, d.y), 4, "X"), **look)


def seat(z):
    return .4 - (.41 - z) * .45


for side in (-1, 1):
    x = side * .27
    strut((x, .36, .41), (x, .03, -.37), .1, .032, SHADE, bevel=.01, wobble=.006)
    chair.board((.034, .6, .085), (side * .29, .3, .32), PAINT, bevel=.01, skip=("-y",), wobble=.006)
    strut((x, .06, -.33), (side * .3, .6, -.28), .07, .03, SHADE, bevel=.008, wobble=.006)
    chair.board((.03, .09, .1), (side * .29, .56, .36), SHADE, bevel=.008, wobble=.004)
    arm = [(-.075, .4), (.055, .4), (.07, .36), (.075, .31), (.075, -.4), (-.04, -.4), (-.075, -.36)]
    if side < 0:
        arm = [(-x0, z) for x0, z in arm]
    chair.slab(arm, .025, (side * .34, .615, .05), lit(PAINT, 1.04), Matrix.Rotation(.04, 4, "X") @ Matrix.Rotation(pi / 2, 4, "X"), bevel=.006,
               shade=(.95, 1.05))
    for z in (.36, -.28):
        chair.nail((side * .3, .629, z), (0, 1, 0), .007, IRON)

for k in range(6):
    z = .38 - k * .085
    chair.board((.6, .022, .07), (0, seat(z), z), PAINT if k % 2 else lit(PAINT, 1.05), Matrix.Rotation(-.42, 4, "X"), bevel=.007,
                wobble=.008, shade=(.85, 1.08))
    for x in (-.27, .27):
        chair.nail((x, seat(z) + .012, z), (0, 1, 0), .006, IRON)

# The back: seven slats fanning out from the seat, longest in the middle, each with a rounded top, on two cross rails.
for k in range(7):
    x = (k - 3) * .084
    length = .7 + .16 * (1 - (x / .3) ** 2)
    foot = Vector((x * .82, .2, -.15))
    head = Vector((x * 1.18, .2 + cos(LEAN) * length, -.15 - sin(LEAN) * length))
    up = (head - foot).normalized()
    across = (Vector((1, 0, 0)) - up * up.x).normalized()
    spin = Matrix((across, up, across.cross(up))).transposed().to_4x4()
    span = (head - foot).length
    w = .037 * pick.uniform(.97, 1.03)
    outline = [(-w, 0), (w, 0), (w, span - .03), (w * .6, span - .008), (0, span), (-w * .6, span - .008), (-w, span - .03)]
    chair.slab(outline, .022, foot, lit(PAINT, pick.uniform(.95, 1.06)), spin, bevel=.005, shade=(.85, 1.08))
for s, width in ((.22, .58), (.62, .68)):
    y = .2 + cos(LEAN) * .75 * s
    z = -.175 - sin(LEAN) * .75 * s
    chair.board((width, .06, .022), (0, y, z), SHADE, Matrix.Rotation(-LEAN, 4, "X"), bevel=.007, wobble=.004)
    for k in (-3, 3):
        chair.nail(((k * .084) * (.82 + .36 * s), y, z + .012), (0, sin(LEAN), cos(LEAN)), .006, IRON)

# A mug of tea on the right arm.
mug = Vector((.35, .628, .27))
chair.lathe([(.03, 0, lit(CREAM, .8)), (.034, .01, CREAM), (.035, .066, lit(CREAM, 1.05)), (.035, .072, GLAZE), (.03, .074, GLAZE),
             (.03, .06, TEA), (.001, .06, TEA)], mug, sides=10)
chair.tube([mug + Vector((.033, .055, 0)), mug + Vector((.056, .046, 0)), mug + Vector((.054, .02, 0)), mug + Vector((.033, .014, 0))],
           [.005] * 4, CREAM, sides=4, flat=Vector((0, 0, 1)))

chair.export()
