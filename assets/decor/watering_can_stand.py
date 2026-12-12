from math import cos, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb, species

# A two-tier potting stand of weathered boards holding watering cans, a potted geranium and a spool of twine, with one
# more can set down on the grass in front.
WOOD = rgb(0x9b7a58)
LIGHT = rgb(0xa98762)
ZINC = rgb(0xa9b1b5)
SAGE = rgb(0x7d9a86)
CLAY = rgb(0xbf6f48)
TWINE = rgb(0xc9b48a)
LEAF = (rgb(0x3f6b35), rgb(0x6f9a48))
STEM = rgb(0x4f7f38)
BLOOM = (rgb(0xc8402f), rgb(0xe8746a))
HEART = (rgb(0x8a2a1c), rgb(0xd9534f))

stand = Piece(311)
pick = stand.random

for x in (-.3, .3):
    stand.beam((x, 0, .18), (x, .62, -.08), (.04, .05), WOOD)
    stand.beam((x, 0, -.18), (x, .62, -.14), (.04, .05), WOOD)
for k in range(3):
    z = .12 - k * .11
    stand.board((.64, .025, .1), (0, .27, z), LIGHT if k % 2 else WOOD, bevel=.008, wobble=.008, shade=(.8, 1.1))
    for x in (-.3, .3):
        stand.nail((x, .284, z), (0, 1, 0), .006, IRON)
for k in range(2):
    z = -.05 - k * .1
    stand.board((.64, .025, .09), (0, .55, z), LIGHT if k % 2 else WOOD, bevel=.008, wobble=.008, shade=(.8, 1.1))
stand.board((.6, .04, .02), (0, .1, -.17), WOOD, bevel=.006)


# A watering can standing at `at`, `size` times full size, its spout turned `turn` from +x.
def can(at, size, color, turn):
    at = Vector(at)
    spin = Matrix.Rotation(turn, 3, "Y")

    def to(x, y, z=0):
        return at + spin @ (Vector((x, y, z)) * size)

    rings = [(.098, 0, lit(color, .7)), (.1, .01, color), (.09, .2, lit(color, 1.1)), (.094, .205, lit(color, 1.2)), (.088, .21, color),
             (.03, .212, lit(color, .8))]
    stand.lathe([(r * size, y * size, c) for r, y, c in rings], at, sides=12)
    for y in (.04, .16):
        r = (.1 - y * .05) * size
        stand.band([(r + .004 * size, (y - .008) * size, lit(color, .85)), (r + .004 * size, (y + .008) * size, lit(color, 1.15))], at,
                   sides=12, smooth=False)
    stand.tube([to(-.075, .2), to(-.06, .26), to(0, .29), to(.06, .26), to(.075, .2)], [.009 * size] * 5, color, sides=5,
               flat=spin @ Vector((0, 0, 1)))
    stand.tube([to(-.085, .19), to(-.135, .16), to(-.14, .1), to(-.09, .05)], [.009 * size] * 4, color, sides=5,
               flat=spin @ Vector((0, 0, 1)))
    stand.tube([to(.07, .04), to(.16, .12), to(.24, .22), to(.27, .26)], [.014 * size, .012 * size, .011 * size, .01 * size], color,
               sides=6, flat=spin @ Vector((0, 0, 1)))
    stand.tube([to(.262, .25), to(.29, .28)], [.016 * size, .03 * size], lit(color, 1.1), sides=8, flat=spin @ Vector((0, 0, 1)))


can((-.12, .283, .03), 1.15, ZINC, -.35)
can((.08, .563, -.1), .8, SAGE, 2.6)
can((.19, 0, .24), .9, lit(ZINC, .92), -2.2)

pot = Vector((.17, .283, .05))
stand.pot(pot, .07, CLAY)
top = pot + Vector((0, .105, 0))
for k in range(7):
    a = tau * k / 7 + pick.uniform(-.2, .2)
    stand.leaf(top, Vector((cos(a), pick.uniform(.3, .8), sin(a))), pick.uniform(.06, .08), *LEAF, part="Sway", outline=species.HEART,
               spokes=6, rings=2, width=1.1, droop=.2)
for k in range(3):
    a = tau * k / 3 + .4
    head = top + Vector((cos(a) * .03, .1 + .02 * k, sin(a) * .03))
    stand.tube([top, head], [.004, .003], STEM, sides=4, part="Sway")
    for i in range(5):
        b = tau * i / 5
        stand.flower(head + Vector((cos(b) * .018, pick.uniform(-.004, .008), sin(b) * .018)), Vector((cos(b) * .6, 1, sin(b) * .6)), .016,
                     BLOOM, HEART, part="Sway", petals=5, detail=1)
stand.lathe([(.035, 0, lit(TWINE, .8)), (.037, .01, TWINE), (.037, .045, lit(TWINE, 1.1)), (.035, .05, TWINE), (.012, .052, lit(TWINE, .6))],
            (-.2, .563, -.08), sides=10)

stand.export()
