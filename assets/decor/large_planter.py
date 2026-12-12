from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb, species

# A square planter of sage-painted staves between capped corner posts on little feet, full of dark soil, with a clipped
# box ball on a short trunk standing out of it and two trails of ivy spilling over the front corners in the wind.
PAINT = rgb(0x7d8f84)
SHADE = rgb(0x718378)
FOOT = rgb(0x5c6a61)
SOIL = rgb(0x4a3426)
BARK = rgb(0x5e4632)
BOX = [rgb(c) for c in (0x3f6b35, 0x4a7a3a, 0x37602f, 0x55853f)]
IVY = (rgb(0x3a6a2e), rgb(0x7fae55))
VINE = rgb(0x55542f)
HALF, TALL = .26, .56
BALL, RADIUS = Vector((0, .955, 0)), .29

planter = Piece(322)
pick = planter.random

for x in (-1, 1):
    for z in (-1, 1):
        planter.board((.07, TALL - .03, .07), (x * HALF, .03 + (TALL - .03) / 2, z * HALF), PAINT, bevel=.012, skip=("-y",), wobble=.006)
        planter.board((.085, .04, .085), (x * HALF, .02, z * HALF), FOOT, bevel=.01, wobble=.004)
for turn in range(4):
    spin = Matrix.Rotation(turn * pi / 2, 4, "Y")
    for k in range(5):
        across = -HALF + .06 + k * (2 * HALF - .12) / 4
        planter.board((.088, TALL - .07, .024), spin @ Vector((across, .04 + (TALL - .07) / 2, HALF - .012)), PAINT if k % 2 else SHADE, spin, bevel=.006,
                      wobble=.01, shade=(.8, 1.06))
        planter.nail(spin @ Vector((across, TALL - .08, HALF + .001)), spin @ Vector((0, 0, 1)), .006, IRON)
    planter.board((2 * HALF + .1, .03, .08), spin @ Vector((0, TALL + .015 + .002 * (turn % 2), HALF)), lit(PAINT, 1.08), spin, bevel=.008, wobble=.004,
                  shade=(.85, 1.1))
rows = 4
soil = [Vector((-HALF + .03 + i * (2 * HALF - .06) / rows, TALL - .015 + .012 * sin(pi * i / rows) * sin(pi * j / rows), -HALF + .03 + j * (2 * HALF - .06) / rows))
        for j in range(rows + 1) for i in range(rows + 1)]
planter.surface(soil, [(j * (rows + 1) + i, (j + 1) * (rows + 1) + i, (j + 1) * (rows + 1) + i + 1, j * (rows + 1) + i + 1) for j in range(rows) for i in range(rows)],
                [lit(SOIL, pick.uniform(.8, 1.15)) for _ in soil], smooth=True)

# The box ball: a dense clipped mass with small leaves standing out over its upper half, and the trunk it stands on.
planter.tube([Vector((0, TALL - .02, 0)), Vector((.012, TALL + .1, .004)), BALL - Vector((0, RADIUS * .7, 0))], [.03, .026, .022], BARK, sides=6,
             flat=Vector((0, 0, 1)))
planter.blob(BALL, (RADIUS * .96, RADIUS * .9, RADIUS * .96), BOX[0], sides=18, rings=10, lumps=.06)
for k in range(260):
    out = Vector((pick.uniform(-1, 1), pick.uniform(-.2, 1), pick.uniform(-1, 1))).normalized()
    if out.y < .08:
        continue
    at = BALL + Vector((out.x * RADIUS * .96, out.y * RADIUS * .9, out.z * RADIUS * .96))
    along = out.cross(Vector((pick.uniform(-1, 1), pick.uniform(-1, 1), pick.uniform(-1, 1)))).normalized()
    planter.leaf(at - out * .012, along + out * .6, .036, BOX[k % 4], lit(BOX[(k + 1) % 4], 1.35), outline=species.CHERRY, spokes=4, rings=1,
                 width=1.3, droop=.05)

# Ivy rooted by the two front corners, running over the cap and hanging down the front staves.
for side in (-1, 1):
    root = Vector((side * (HALF - .08), TALL - .01, HALF - .08))
    path = [root, Vector((side * .17, TALL + .035, HALF + .01)), Vector((side * .15, TALL - .03, HALF + .035)), Vector((side * .12, TALL - .2, HALF + .03)),
            Vector((side * .16, TALL - .4, HALF + .035))]
    planter.tube(path, [.005, .005, .004, .004, .003], VINE, sides=3, part="Sway", flat=Vector((1, 0, 0)))
    for k in range(14):
        t = (k + .5) / 14
        i = min(int(t * 4), 3)
        at = path[i].lerp(path[i + 1], t * 4 - i)
        a = pick.uniform(0, tau)
        planter.leaf(at, Vector((cos(a) * .8, pick.uniform(-.9, .1), .6 + .3 * sin(a))), pick.uniform(.055, .07), *IVY, part="Sway",
                     outline=species.HEART, spokes=5, rings=1, width=.9, droop=.1)

planter.export()
