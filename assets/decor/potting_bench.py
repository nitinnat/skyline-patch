from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb, species

# A weathered potting bench: four square legs, the back two running up to carry a tongue-and-groove backboard and a
# shelf on shaped brackets, a worktop of five planks nailed to its rails, and a slatted shelf low down. On the shelf
# above stand clay pots of herbs and one empty; on the worktop a seed tray of seedlings, a pot of flowering daisies,
# a ball of twine and a trowel. Below, a stack of pots and a sack of compost; a fork and a hand spade hang from the
# backboard.
WOOD = rgb(0x8a6a4a)
LIGHT = rgb(0x9b7a58)
DARK = rgb(0x5e4430)
CLAY = rgb(0xbf6f48)
SOIL = rgb(0x4a3426)
TRAY = rgb(0x3f3a36)
SACK = rgb(0xc9b48a)
TWINE = rgb(0xc9a46a)
STEEL = rgb(0x9aa0a6)
HANDLE = rgb(0x8a5a36)
LEAVES = [rgb(c) for c in (0x4a7a3a, 0x5b8a3a, 0x3f6b35, 0x6a9a48)]
SPROUT = (rgb(0x6a9a3a), rgb(0xa8d070))
LENGTH, DEPTH, TOP, TALL, SHELF = 1.6, .54, .84, 1.5, 1.24
BACK = -DEPTH / 2 + .03

bench = Piece(341)
pick = bench.random


def clay_pot(at, radius, empty=False):
    at = Vector(at)
    tall = radius * 1.4
    bench.lathe([(radius * .7, 0, lit(CLAY, .72)), (radius * .92, tall * .8, CLAY), (radius * 1.04, tall * .82, lit(CLAY, 1.08)),
                 (radius * 1.04, tall, lit(CLAY, 1.12)), (radius * .88, tall, lit(CLAY, .8)), (radius * .84, tall * .7 if empty else tall - .015,
                                                                                                   lit(CLAY, .5) if empty else SOIL)],
                at, sides=10)
    return at + Vector((0, tall - .01, 0))


def herbs(at, radius, count, part="Sway"):
    for k in range(count):
        a = tau * k / count + pick.uniform(-.3, .3)
        out = Vector((cos(a), pick.uniform(.5, 1.2), sin(a)))
        bench.leaf(at + Vector((cos(a) * radius * .2, pick.uniform(0, .03), sin(a) * radius * .2)), out, pick.uniform(.05, .07) * radius / .055,
                   LEAVES[k % 4], lit(LEAVES[(k + 1) % 4], 1.4), part=part, outline=species.BROAD, spokes=4, rings=1, width=1.2, droop=.35)


# The frame: legs, the rails under the worktop and the shelf, and the shaped brackets under the top shelf.
for x in (-1, 1):
    for z in (-1, 1):
        tall = TALL if z < 0 else TOP - .015
        bench.board((.06, tall, .06), (x * (LENGTH - .06) / 2, tall / 2, z * (DEPTH - .06) / 2), WOOD, bevel=.012, wobble=.006)
    bench.board((.04, .07, DEPTH - .1), (x * (LENGTH - .06) / 2, TOP - .05, 0), DARK, bevel=.01, wobble=.004)
    bench.board((.04, .05, DEPTH - .1), (x * (LENGTH - .06) / 2, .17, 0), DARK, bevel=.01, wobble=.004)
for z in (-1, 1):
    bench.board((LENGTH - .12, .07, .035), (0, TOP - .05, z * (DEPTH - .06) / 2), DARK, bevel=.01, wobble=.003)
    bench.board((LENGTH - .12, .05, .035), (0, .17, z * (DEPTH - .06) / 2), lit(DARK, .9), bevel=.01, wobble=.003)

# The worktop, five planks each with a nail at each end, and the low shelf of slats with gaps between.
for k in range(5):
    z = DEPTH / 2 - .055 - k * .107
    bench.board((LENGTH + .02, .03, .1), (0, TOP, z), LIGHT if k % 2 else WOOD, bevel=.008, wobble=.005, shade=(.8, 1.08))
    for x in (-1, 1):
        bench.nail((x * (LENGTH - .06) / 2, TOP + .016, z + pick.uniform(-.015, .015)), (0, 1, 0), .007)
for k in range(4):
    bench.board((LENGTH - .12, .022, .09), (0, .205, DEPTH / 2 - .08 - k * .12), WOOD if k % 2 else LIGHT, bevel=.006, wobble=.006, shade=(.8, 1.05))

# The backboard of upright boards with a rail behind, the top shelf and its two brackets.
for k in range(9):
    x = -.72 + k * .18
    bench.board((.172, .62, .02), (x, TOP + .33, BACK), LIGHT if k % 2 else WOOD, bevel=.005, wobble=.008, shade=(.82, 1.04))
    bench.nail((x, TOP + .58, BACK + .012), (0, 0, 1), .006)
bench.board((LENGTH - .04, .03, .2), (0, SHELF, BACK + .1), WOOD, bevel=.008, wobble=.004, shade=(.8, 1.08))
bench.board((LENGTH - .04, .02, .03), (0, SHELF + .025, BACK + .19), lit(WOOD, 1.05), bevel=.006, wobble=.003)
for x in (-.6, .6):
    bench.slab([(0, 0), (.17, 0), (.17, .03), (.04, .03), (0, -.13)], .03, (x, SHELF - .015, BACK + .015), DARK, Matrix.Rotation(-pi / 2, 4, "Y"),
               bevel=.006)

# On the top shelf: four pots of herbs and one waiting empty.
for x, r in ((-.55, .06), (-.35, .05), (.0, .055), (.32, .06), (.55, .05)):
    top = clay_pot((x, SHELF + .015, BACK + .1), r, empty=x == 0)
    if x:
        herbs(top, r, 14)

# On the worktop: a seed tray of seedlings in rows, a pot of daisies, twine and a trowel.
bench.box((.42, .06, .28), (-.38, TOP + .045, .05), TRAY, bevel=.008, skip=("+y",), shade=(.8, 1.1))
bench.box((.4, .01, .26), (-.38, TOP + .065, .05), SOIL, weather=False)
for i in range(12):
    at = Vector((-.53 + (i % 4) * .1, TOP + .07, -.04 + (i // 4) * .09))
    bench.tube([at, at + Vector((0, .03, 0))], [.002, .002], SPROUT[0], sides=3, part="Sway")
    for side in (-1, 1):
        bench.leaf(at + Vector((0, .03, 0)), Vector((side, .5, pick.uniform(-.3, .3))), .022, *SPROUT, part="Sway", outline=species.COTYLEDON,
                   spokes=3, rings=1, width=1.2, droop=.1)
top = clay_pot((.18, TOP + .015, .06), .09)
herbs(top, .09, 16)
for k in range(9):
    a = tau * k / 9 + pick.uniform(-.2, .2)
    at = top + Vector((cos(a) * .06, .06 + pick.uniform(0, .03), sin(a) * .06))
    bench.flower(at, Vector((cos(a) * .4, 1, sin(a) * .4)), .02, (rgb(0xeee6d6), rgb(0xfaf6ee)), (rgb(0xe8b82a), rgb(0xf4d050)), part="Sway",
                 petals=8, cup=.1, detail=1)
bench.lathe([(.04, 0, lit(TWINE, .8)), (.044, .02, TWINE), (.04, .045, lit(TWINE, 1.1)), (.02, .058, TWINE), (.001, .06, lit(TWINE, 1.15))],
            (.5, TOP + .015, .1), sides=10)
coil = [Vector((.5 + .043 * cos(t * .7), TOP + .02 + .0013 * t, .1 + .043 * sin(t * .7))) for t in range(30)]
bench.tube(coil, [.003] * 30, lit(TWINE, .85), sides=3, flat=Vector((1, 0, 0)))
spin = Matrix.Rotation(.7, 4, "Y")
bench.slab([(-.025, 0), (.025, 0), (.02, .06), (0, .085), (-.02, .06)], .006, Vector((0, TOP + .02, .15)), STEEL, spin @ Matrix.Rotation(-pi / 2, 4, "X"))
bench.tube([spin @ Vector((0, 0, -.01)) + Vector((0, TOP + .03, .15)), spin @ Vector((0, 0, -.12)) + Vector((0, TOP + .03, .15))], [.012, .013], HANDLE, sides=7,
           flat=Vector((0, 1, 0)))

# Below: a stack of pots and a sack of compost slumped against the leg.
for k in range(4):
    clay_pot((-.6 + k * .02, .216 + k * .045, .05), .1 - k * .004, empty=True)
bench.blob((.45, .33, .02), (.2, .13, .15), SACK, sides=10, rings=5, lumps=.1)
bench.blob((.45, .46, .02), (.06, .04, .05), lit(SACK, .9), sides=6, rings=2, lumps=.15)
bench.tube([(.4, .47, .02), (.5, .47, .02)], [.012, .012], lit(TWINE, .8), sides=4, flat=Vector((0, 1, 0)))

# A fork and a hand spade hanging from hooks on the backboard.
for x, tines in ((.35, 3), (.62, 0)):
    bench.tube([(x, 1.1, BACK + .01), (x, 1.1, BACK + .05), (x, 1.12, BACK + .06)], [.004] * 3, IRON, sides=4, flat=Vector((1, 0, 0)))
    bench.tube([(x, 1.1, BACK + .07), (x, .99, BACK + .07)], [.012, .014], HANDLE, sides=7, flat=Vector((0, 0, 1)))
    if tines:
        for t in range(tines):
            bench.tube([(x + (t - 1) * .016, .99, BACK + .07), (x + (t - 1) * .018, .9, BACK + .072)], [.004, .003], STEEL, sides=4, flat=Vector((0, 0, 1)))
    else:
        bench.slab([(-.026, 0), (.026, 0), (.022, -.07), (0, -.095), (-.022, -.07)], .006, (x, .99, BACK + .07), STEEL)

bench.export()
