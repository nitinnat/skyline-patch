from math import cos, sin, tan, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb

# A wooden bird table: a square post on a cross of feet halved into each other and braced on all four sides, a tray
# with a rail round it left open at the corners to drain, four corner posts and a little roof of sage shingles with a
# gable at front and back. Seed is scattered on the tray beside half an apple and a few berries.
WOOD = rgb(0x8a6a4a)
LIGHT = rgb(0x9b7a58)
DARK = rgb(0x5e4430)
SAGE = [rgb(c) for c in (0x6f8a76, 0x627c69, 0x7a937f, 0x5a7462)]
SEEDS = [rgb(c) for c in (0x3a2a1e, 0xc9a46a, 0xe0c88a)]
TRAY, RIDGE_Y, PITCH, RUN, LENGTH = 1.16, 1.64, .5, .3, .58

table = Piece(343)
pick = table.random

for turn in (0, 1):
    spin = Matrix.Rotation(turn * tau / 4, 4, "Y")
    table.board((.52, .05, .07), (0, .025 + .002 * turn, 0), DARK if turn else WOOD, spin, bevel=.012, wobble=.004, shade=(.75, 1))
for k in range(4):
    a = tau * k / 4
    out = Vector((sin(a), 0, cos(a)))
    table.beam(out * .2 + Vector((0, .05, 0)), out * .04 + Vector((0, .32, 0)), (.03, .04), LIGHT, wobble=.004)
    table.nail(out * .045 + Vector((0, .3, 0)), out, .006)
table.board((.07, 1.12, .07), (0, .6, 0), WOOD, bevel=.014, wobble=.003, shade=(.8, 1.05))

# The tray and its rail, open at the corners.
table.board((.48, .03, .42), (0, TRAY, 0), LIGHT, bevel=.008, wobble=.002, shade=(.8, 1.08))
for side in (-1, 1):
    table.board((.38, .035, .02), (0, TRAY + .032, side * .2), WOOD, bevel=.006, wobble=.004)
    table.board((.02, .035, .3), (side * .23, TRAY + .032, 0), WOOD, bevel=.006, wobble=.004)
for x in (-1, 1):
    for z in (-1, 1):
        table.board((.035, .36, .035), (x * .21, TRAY + .195, z * .18), DARK, bevel=.008, wobble=.006)
for x in (-1, 1):
    table.board((.035, .035, LENGTH - .14), (x * .21, TRAY + .37, 0), DARK, bevel=.008, wobble=.003)

# The roof: two slopes of sage shingles from a ridge running front to back, with gable boards and a ridge cap.
ridge = Vector((0, RIDGE_Y, -LENGTH / 2))
for side in (1, -1):
    down = Vector((side * cos(PITCH), -sin(PITCH), 0))
    table.shingles(ridge, (0, 0, 1), down, LENGTH, RUN / cos(PITCH) + .02, SAGE, .1, .075, .008, butts=True)
for end, face in ((-LENGTH / 2 + .03, -1), (LENGTH / 2 - .03, 1)):
    table.slab([(-RUN + .07, 0), (RUN - .07, 0), (0, (RUN - .07) * tan(PITCH))], .018, (0, RIDGE_Y - RUN * tan(PITCH) + .05, end), LIGHT,
               shade=(.7, .95))
    for side in (1, -1):
        table.beam((0, RIDGE_Y + .006, end + face * .015), (side * (RUN + .02), RIDGE_Y + .006 - (RUN + .02) * tan(PITCH), end + face * .015), (.04, .018),
                   DARK, wobble=.004)
table.board((.035, .035, LENGTH + .03), (0, RIDGE_Y + .018, 0), lit(SAGE[1], .8), bevel=.01, wobble=.002)

# What the birds come for.
for i in range(30):
    at = Vector((pick.uniform(-.19, .19), TRAY + .017, pick.uniform(-.17, .17)))
    s = pick.uniform(.006, .009)
    table.face([at + Vector((-s, 0, 0)), at + Vector((0, 0, s * .7)), at + Vector((s, 0, 0)), at + Vector((0, 0, -s * .7))], [SEEDS[i % 3]] * 4,
               weather=False)
apple = Vector((.1, TRAY + .016, .05))
table.lathe([(.046, 0, rgb(0xf2e6c4)), (.046, .004, rgb(0xb8402e)), (.05, .02, lit(rgb(0xb8402e), 1.1)), (.04, .042, rgb(0xa0362a)),
             (.012, .05, rgb(0x8a3024)), (.001, .049, rgb(0x8a3024))], apple, sides=12)
for x, z in ((-.12, .08), (-.09, .11), (-.14, .12)):
    table.blob((x, TRAY + .03, z), (.015, .014, .015), rgb(0x5a2a4a), sides=6, rings=2, lumps=.05)

table.export()
