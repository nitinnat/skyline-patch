from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import Piece, lit, mix, rgb

# A sage gingham blanket spread on the grass, rumpled a little, with a wicker hamper on it,
# a lemonade bottle, two mugs, a bowl of strawberries, a book left open face down and a folded napkin.
CHECKS = [rgb(c) for c in (0xf3ecdc, 0xb9c9b2, 0x7d9a7f)]
WICKER = rgb(0xc79a5c)
WEAVE = rgb(0xa77a42)
STRAP = rgb(0x6b4a2f)
GLASS = rgb(0x8fb08a)
LEMONADE = rgb(0xf0e2a0)
CORK = rgb(0xd8c49a)
CREAM = rgb(0xefe6d2)
BERRY = rgb(0xc0392b)
COVER = rgb(0x5f7f95)
PAGES = rgb(0xf2ead6)
ACROSS, DEEP, CELL = 12, 7, .13

blanket = Piece(321)
pick = blanket.random


def ground(x, z):
    return .006 + .005 * sin(x * 10 + z * 7) * sin(z * 13 - x * 3) + .004 * sin(x * 4.7 - z * 9)


# The blanket, each check its own square so its colour stays crisp.
for i in range(ACROSS):
    for j in range(DEEP):
        x0, z0 = (i - ACROSS / 2) * CELL, (j - DEEP / 2) * CELL
        corners = [Vector((x, 0, z)) for x, z in ((x0, z0), (x0, z0 + CELL), (x0 + CELL, z0 + CELL), (x0 + CELL, z0))]
        for c in corners:
            c.y = ground(c.x, c.z)
        tone = lit(CHECKS[(i % 2) + (j % 2)], pick.uniform(.97, 1.03))
        blanket.face(corners, [lit(tone, .96 + .1 * c.y / .015) for c in corners], weather=False)

# The hamper: a woven box banded in darker cane, its two lids hinged at the middle, a bent cane handle and a strap.
spin = Matrix.Rotation(.25, 4, "Y")
at = Vector((-.45, .012, -.1))
blanket.box((.36, .16, .24), at + Vector((0, .08, 0)), WICKER, spin, bevel=.02, shade=(.78, 1.05), weather=False)
for y in (.035, .08, .125):
    blanket.box((.366, .014, .246), at + Vector((0, y, 0)), WEAVE, spin, bevel=.004, weather=False)
for side in (-1, 1):
    blanket.box((.37, .022, .126), at + spin @ Vector((0, .171 + .004 * side, side * .062)), lit(WICKER, 1.08), spin @ Matrix.Rotation(side * .06, 4, "X"),
                bevel=.008, shade=(.9, 1.1), weather=False)
handle = [at + spin @ Vector((.1 * cos(a), .18 + .1 * sin(a), 0)) for a in (pi * k / 6 for k in range(7))]
blanket.tube(handle, [.01] * 7, WEAVE, sides=5, flat=spin @ Vector((0, 0, 1)))
blanket.box((.1, .03, .016), at + spin @ Vector((0, .15, .123)), STRAP, spin, bevel=.005, weather=False)

# A bottle of lemonade with a cork, two mugs, and a bowl heaped with strawberries.
bottle = Vector((-.15, .012, .22))
blanket.lathe([(.034, 0, lit(GLASS, .8)), (.036, .02, GLASS), (.036, .12, lit(GLASS, 1.05)), (.02, .16, GLASS), (.013, .21, lit(GLASS, 1.1)),
               (.015, .22, GLASS), (.012, .25, CORK), (.001, .25, CORK)], bottle, sides=10, weather=False)
blanket.band([(.032, .04, LEMONADE), (.032, .1, lit(LEMONADE, 1.05))], bottle + Vector((0, .002, 0)), sides=10)
for x, z in ((.05, .25), (.15, .2)):
    mug = Vector((x, .012, z))
    blanket.lathe([(.03, 0, lit(CREAM, .8)), (.035, .01, CREAM), (.036, .06, lit(CREAM, 1.05)), (.031, .062, CREAM), (.031, .048, rgb(0xe0b86a)),
                   (.001, .048, rgb(0xe0b86a))], mug, sides=10, weather=False)
    blanket.tube([mug + Vector((.034, .048, 0)), mug + Vector((.056, .038, 0)), mug + Vector((.054, .016, 0)), mug + Vector((.034, .012, 0))],
                 [.005] * 4, CREAM, sides=4, flat=Vector((0, 0, 1)))
bowl = Vector((.3, .012, -.05))
blanket.lathe([(.04, 0, lit(CREAM, .75)), (.07, .03, CREAM), (.08, .055, lit(CREAM, 1.08)), (.072, .056, CREAM), (.06, .04, lit(CREAM, .9)),
               (.001, .035, lit(CREAM, .9))], bowl, sides=12, weather=False)
for k in range(9):
    a = tau * k / 7 + pick.uniform(-.2, .2)
    r = 0 if k == 8 else .035 if k < 7 else .01
    berry = bowl + Vector((cos(a) * r, .055 + (.012 if k > 6 else 0), sin(a) * r))
    blanket.blob(berry, (.016, .019, .016), lit(BERRY, pick.uniform(.9, 1.1)), sides=5, rings=2, lumps=.05)
    blanket.lathe([(.012, 0, rgb(0x4f7f38)), (.001, .004, rgb(0x6f9a48))], berry + Vector((0, .016, 0)), sides=4, smooth=False, weather=False)

# A book left open face down, its spine to the camera, and a folded napkin.
book = Vector((.5, .012, .18))
turn = Matrix.Rotation(-.4, 4, "Y")
for side in (-1, 1):
    blanket.box((.085, .012, .12), book + turn @ Vector((side * .044, .012 - .004 * abs(side), 0)), COVER, turn @ Matrix.Rotation(side * -.12, 4, "Z"),
                bevel=.003, weather=False)
    blanket.box((.078, .01, .112), book + turn @ Vector((side * .042, .004, 0)), PAGES, turn @ Matrix.Rotation(side * -.12, 4, "Z"), weather=False)
blanket.box((.13, .012, .13), Vector((.08, .018, -.18)), mix(CREAM, CHECKS[2], .15), Matrix.Rotation(.5, 4, "Y"), bevel=.004, weather=False)

blanket.export()
