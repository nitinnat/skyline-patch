from math import atan2, cos, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb, species

# A timber garden wheelbarrow at rest on its legs: a spoked wooden wheel with an iron tyre at the front, two long
# handles running back from its axle with worn grips, and a tray of boards nailed between them, flared at the sides
# and raked at the front. It is full of soil with two pots of flowering pansies in it, a trowel stuck in, and a pair of
# gardening gloves thrown over the side.
TEAK = rgb(0xa8784c)
BOARDS = rgb(0xb38552)
GRIP = rgb(0x5e3d22)
SOIL = rgb(0x5a3f2c)
CLAY = rgb(0xbf6f48)
LEAF = (rgb(0x3f6b35), rgb(0x6f9a52))
PANSY = [(rgb(0x6a4aa0), rgb(0xa88ad0)), (rgb(0xe0b830), rgb(0xf6e27a))]
HEART = (rgb(0x2a1a3a), rgb(0xe8c040))
GLOVE = rgb(0x86a08a)
STEEL = rgb(0x9aa0a6)
WHEEL, AXLE = .125, Vector((-.36, .125, 0))

barrow = Piece(337)
pick = barrow.random

# The wheel: a felloe of wood under an iron tyre, eight spokes, and a hub on the axle between the handles.
for radius, thick, color in ((WHEEL, .018, IRON), (WHEEL - .018, .02, TEAK)):
    ring = [AXLE + Vector((radius * cos(a), radius * sin(a), 0)) for a in (tau * k / 20 for k in range(21))]
    barrow.tube(ring, [thick] * 21, color, sides=5, flat=Vector((0, 0, 1)))
for k in range(8):
    a = tau * k / 8
    barrow.tube([AXLE, AXLE + Vector(((WHEEL - .03) * cos(a), (WHEEL - .03) * sin(a), 0))], [.008, .007], TEAK, sides=4, flat=Vector((0, 0, 1)))
barrow.tube([AXLE - Vector((0, 0, .06)), AXLE + Vector((0, 0, .06))], [.022, .022], lit(TEAK, .9), sides=8)
barrow.tube([AXLE - Vector((0, 0, .075)), AXLE + Vector((0, 0, .075))], [.008, .008], IRON, sides=5)

# The handles, from the axle up past the tray to the grips, and the legs under the tray's back.
for side in (-1, 1):
    barrow.beam(AXLE + Vector((0, 0, side * .065)), (-.16, .26, side * .14), (.032, .03), TEAK, bevel=.007, wobble=.004)
    barrow.beam((-.17, .255, side * .14), (.4, .36, side * .17), (.034, .036), TEAK, bevel=.008, wobble=.004)
    barrow.tube([Vector((.38, .356, side * .17)), Vector((.47, .372, side * .172))], [.02, .019], GRIP, sides=7)
    barrow.beam((.19, .31, side * .155), (.21, 0, side * .16), (.032, .032), TEAK, bevel=.007, wobble=.004)
    barrow.board((.05, .012, .04), (.21, .006, side * .16), IRON, bevel=.003, wobble=0)

# The tray: a floor of boards, flared side boards and a raked front and back, nailed at their corners.
floor = .275
for k in range(4):
    barrow.board((.42, .018, .07), (.03, floor, -.105 + k * .07), BOARDS, bevel=.004, wobble=.006, shade=(.85, 1.05))
for side in (-1, 1):
    barrow.board((.46, .16, .02), (.04, floor + .085, side * .18), BOARDS, Matrix.Rotation(side * .32, 4, "X"), bevel=.005, wobble=.006,
                 shade=(.8, 1.08))
    for x in (-.15, .23):
        barrow.nail((x, floor + .115, side * .201), (0, -.3, side), .006, IRON)
barrow.board((.02, .2, .4), (-.24, floor + .09, 0), BOARDS, Matrix.Rotation(.55, 4, "Z"), bevel=.005, wobble=.006, shade=(.8, 1.08))
barrow.board((.02, .16, .38), (.27, floor + .075, 0), BOARDS, Matrix.Rotation(-.2, 4, "Z"), bevel=.005, wobble=.006, shade=(.8, 1.08))

# Soil heaped in the tray, two clay pots of pansies bedded in it, a trowel stuck in and gloves over the side.
barrow.blob((.03, floor + .1, 0), (.22, .07, .16), SOIL, sides=10, rings=3, lumps=.12)
for x, z, r, colors in ((-.09, .05, .055, PANSY[0]), (.13, -.06, .05, PANSY[1])):
    foot = Vector((x, floor + .12, z))
    barrow.pot(foot, r, CLAY)
    crown = foot + Vector((0, r * 1.5, 0))
    barrow.blob(crown, (r * .85, r * .35, r * .85), LEAF[0], sides=7, rings=2, lumps=.2)
    for k in range(6):
        a = tau * k / 6 + pick.uniform(-.3, .3)
        barrow.leaf(crown, Vector((cos(a), .5, sin(a))), r * .8, *LEAF, part="Sway", outline=species.CHERRY, spokes=4, rings=1, width=.9, droop=.2)
    for k in range(4):
        a = tau * k / 4 + pick.uniform(-.4, .4)
        head = crown + Vector((cos(a) * r * .45, .03, sin(a) * r * .45))
        barrow.flower(head, Vector((cos(a) * .4, 1, sin(a) * .4 + .3)), r * .42, colors, HEART, part="Sway", petals=5, cup=.1,
                      outline=species.ROUND_PETAL, width=.8, detail=1)
handle = Vector((.2, floor + .2, .08))
blade = handle + Vector((-.04, -.1, -.02))
barrow.tube([handle, handle + (handle - blade).normalized() * .09], [.012, .014], rgb(0x8a5a36), sides=6)
barrow.slab([(-.025, 0), (.025, 0), (.02, -.05), (0, -.075), (-.02, -.05)], .006, handle, STEEL,
            Matrix.Rotation(atan2(blade.x - handle.x, handle.y - blade.y), 4, "Z") @ Matrix.Rotation(.3, 4, "Y"), bevel=.001)
for z, turn in ((.19, .3), (.215, -.2)):
    barrow.blob((-.02 + turn * .2, floor + .19, z), (.06, .012, .04), lit(GLOVE, pick.uniform(.92, 1.05)), sides=6, rings=2, lumps=.15)
    barrow.blob((-.02 + turn * .2 + .02, floor + .175, z + .02), (.025, .01, .03), lit(GLOVE, .9), sides=5, rings=2, lumps=.1)

barrow.export()
