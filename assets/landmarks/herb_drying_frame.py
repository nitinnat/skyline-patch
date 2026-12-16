from math import cos, pi, sin, tau

from mathutils import Vector

from kit import IRON, Piece, lit, mix, rgb, species

# The Herb Shelf landmark: a timber drying frame of two splayed trestles joined by a top rail and a lower shelf, with
# bunches of herbs hung head down from pegs along the rail, each tied with twine, and a crock and a trug on the shelf.
TIMBER = rgb(0x93683f)
DARK = rgb(0x6b4a2c)
TWINE = rgb(0xc9b07a)
CROCK = (rgb(0xb98a5a), rgb(0xe6d6b8))
HERBS = [(rgb(0x3e5f36), rgb(0x7a9a58)), (rgb(0x55704a), rgb(0x9fb38a)), (rgb(0x4a6a3a), rgb(0x8aa86a)), (rgb(0x5f7a52), rgb(0xa8b894))]
BLOOM = (rgb(0x8a6ab8), rgb(0xb9a2dc))
HALF, TOP, SPLAY = .42, 1.18, .16

frame = Piece(57502)
pick = frame.random

for x in (-HALF, HALF):
    for z in (-1, 1):
        frame.beam((x, 0, z * SPLAY), (x, TOP, z * .03), (.05, .05), TIMBER, wobble=.006)
    frame.beam((x, .36, -SPLAY * .7), (x, .36, SPLAY * .7), (.04, .03), DARK, wobble=.004)
    frame.nail((x + .026, .36, 0), (1, 0, 0), .007, IRON)
frame.board((2 * HALF + .14, .06, .06), (0, TOP + .02, 0), TIMBER, bevel=.012, wobble=.004)
for z in (-.075, .075):
    frame.board((2 * HALF + .04, .025, .07), (0, .38, z), lit(TIMBER, 1.06), bevel=.006, wobble=.006)

# Pegs along the rail, and from each a bunch: a twine-tied knot of stems, then leaves falling from it, tips down.
for k, x in enumerate((-.3, -.1, .1, .3)):
    dark, light = HERBS[k]
    frame.tube([(x, TOP + .01, .028), (x, TOP + .005, .07)], [.008, .007], DARK, sides=5, flat=Vector((0, 1, 0)))
    knot = Vector((x, TOP - .07, .06))
    frame.tube([(x, TOP + .005, .065), knot], [.004, .004], TWINE, sides=4)
    frame.band([(.018, -.012, TWINE), (.02, 0, lit(TWINE, 1.1)), (.018, .012, TWINE)], knot, sides=6, smooth=False)
    frame.tube([knot + Vector((0, .03, 0)), knot], [.014, .016], lit(dark, .8), sides=6)
    for i in range(18):
        a = tau * i / 18 + pick.uniform(-.2, .2)
        spread = pick.uniform(.15, .45)
        frame.leaf(knot - Vector((0, .01, 0)), Vector((spread * cos(a), -1, spread * sin(a) + .08)), pick.uniform(.16, .24), dark, light,
                   outline=species.PEPPER if k % 2 else species.CITRUS, spokes=4, rings=1, width=.8, fold=.1, droop=-.05)
    if k == 2:
        for i in range(5):
            a = tau * i / 5
            frame.flower(knot + Vector((.05 * cos(a), -.17, .05 * sin(a) + .04)), Vector((cos(a) * .3, -1, sin(a) * .3)), .012, BLOOM,
                         BLOOM, petals=4, cup=.6, detail=1)

# On the shelf: a glazed crock with a lid and a shallow trug of cut sprigs.
crock = Vector((-.2, .395, 0))
frame.lathe([(.06, 0, lit(CROCK[0], .7)), (.075, .05, CROCK[0]), (.072, .12, lit(CROCK[0], 1.05)), (.06, .14, CROCK[1]),
             (.063, .15, CROCK[1]), (.03, .16, lit(CROCK[1], 1.05)), (.012, .175, CROCK[0])], crock, sides=12)
trug = Vector((.2, .395, 0))
frame.lathe([(.09, 0, lit(TIMBER, .7)), (.13, .05, TIMBER), (.12, .05, lit(DARK, .6)), (.08, .012, lit(DARK, .5))], trug, sides=10, smooth=False)
frame.tube([trug + Vector((-.11, .05, 0)), trug + Vector((-.06, .14, 0)), trug + Vector((.06, .14, 0)), trug + Vector((.11, .05, 0))],
           [.008] * 4, DARK, sides=5, flat=Vector((0, 0, 1)))
for i in range(6):
    a = pi * i / 5
    dark, light = HERBS[i % 4]
    frame.leaf(trug + Vector((.05 * cos(a) - .02, .04, .03 * sin(a))), Vector((cos(a), .25, .3 * sin(a))), .1, dark, light, spokes=4, rings=1,
               width=.5, droop=.1)

frame.export()
