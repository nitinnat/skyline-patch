from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, mix, rgb

# A little flowering cherry in a cedar planter: planks between capped corner posts round dark soil strewn with fallen
# petals, a twisting trunk forking into limbs, and clouds of blossom over them, lighter where the sun finds them, with
# open flowers all over their surface that flutter in the wind.
CEDAR = rgb(0xa8784c)
POST = rgb(0x6b4a2f)
CAP = rgb(0xb38552)
SOIL = rgb(0x4a3426)
BARK = rgb(0x5e4632)
CLOUD = [rgb(c) for c in (0xd97f9c, 0xe391ab, 0xcf7392, 0xe8a0b6)]
PETALS = [(rgb(a), rgb(b)) for a, b in ((0xf2a9bf, 0xfde4ec), (0xeb93ae, 0xfbd0dd), (0xfbd9e3, 0xffffff))]
HEART = (rgb(0xb0405a), rgb(0xf4d06a))
LEAF = (rgb(0x4d7d3c), rgb(0x8fbf5a))
HALF, TALL = .3, .36

tree = Piece(317)
pick = tree.random

for x in (-1, 1):
    for z in (-1, 1):
        tree.board((.07, TALL + .04, .07), (x * HALF, (TALL + .04) / 2, z * HALF), POST, bevel=.01, skip=("-y",), wobble=.008)
        tree.lathe([(.05, TALL + .04, lit(POST, 1.1)), (.042, TALL + .07, POST), (.001, TALL + .085, lit(POST, 1.2))], (x * HALF, 0, z * HALF), sides=4,
                   smooth=False)
for turn in range(4):
    spin = Matrix.Rotation(turn * pi / 2, 4, "Y")
    for k in range(3):
        y = .02 + (k + .5) * (TALL - .03) / 3
        tree.board((2 * HALF - .06, (TALL - .03) / 3 - .01, .03), spin @ Vector((0, y, HALF - .01)), lit(CEDAR, pick.uniform(.9, 1.08)), spin, bevel=.007,
                   wobble=.01)
        for x in (-HALF + .07, HALF - .07):
            tree.nail(spin @ Vector((x, y, HALF + .006)), spin @ Vector((0, 0, 1)), .007, IRON)
    tree.board((2 * HALF + .04, .026, .07), spin @ Vector((0, TALL + .013, HALF - .01)), CAP, spin, bevel=.007, wobble=.005, shade=(.85, 1.1))
rows = 5
soil = [Vector((-HALF + .03 + i * (2 * HALF - .06) / rows, TALL - .02 + .015 * sin(pi * i / rows) * sin(pi * j / rows), -HALF + .03 + j * (2 * HALF - .06) / rows))
        for j in range(rows + 1) for i in range(rows + 1)]
tree.surface(soil, [(j * (rows + 1) + i, (j + 1) * (rows + 1) + i, (j + 1) * (rows + 1) + i + 1, j * (rows + 1) + i + 1) for j in range(rows) for i in range(rows)],
             [lit(SOIL, pick.uniform(.8, 1.15)) for _ in soil], smooth=True)

# The trunk and its limbs, each limb ending in a cloud of blossom.
trunk = [Vector((0, TALL - .02, 0)), Vector((.03, .55, .01)), Vector((-.01, .75, -.01)), Vector((.01, .9, 0))]
tree.tube(trunk, [.04, .033, .028, .024], BARK, sides=7, flat=Vector((0, 0, 1)))
tree.lathe([(.06, TALL - .03, lit(BARK, .8)), (.04, TALL, BARK), (.001, TALL + .02, BARK)], (0, 0, 0), sides=7)
clouds = [(Vector((0, 1.17, 0)), .2), (Vector((.19, 1.1, .06)), .15), (Vector((-.18, 1.1, -.04)), .16), (Vector((.04, 1.26, -.1)), .14),
          (Vector((-.08, 1.02, .16)), .14), (Vector((.12, 1.0, -.14)), .13), (Vector((.1, 1.2, .14)), .13), (Vector((-.14, 1.24, .05)), .12),
          (Vector((-.06, 1.04, -.18)), .12)]
for centre, size in clouds[1:]:
    fork = Vector((0, .9, 0))
    tree.tube([fork, fork.lerp(centre, .5) + Vector((0, .04, 0)), fork.lerp(centre, .8)], [.02, .014, .01], BARK, sides=5, flat=Vector((0, 0, 1)))
for k, (centre, size) in enumerate(clouds):
    tree.blob(centre, (size, size * .82, size), CLOUD[k % len(CLOUD)], sides=9, rings=4, lumps=.18)

# Open flowers over the clouds, facing out from them, and a few young leaves among them.
for k in range(58):
    centre, size = clouds[k % len(clouds)]
    out = Vector((pick.uniform(-1, 1), pick.uniform(-.25, 1.2), pick.uniform(-.6, 1))).normalized()
    at = centre + Vector((out.x * size, out.y * size * .8, out.z * size)) * pick.uniform(.97, 1.04)
    if k % 7 == 6:
        tree.leaf(at, out + Vector((0, .3, 0)), .05, *LEAF, part="Sway", spokes=4, rings=1, width=.6, droop=.1)
        continue
    tree.flower(at, out, pick.uniform(.042, .05), PETALS[k % len(PETALS)], HEART, part="Sway", petals=5, cup=.25, detail=1)

# Petals fallen on the soil and the cap rail.
for k in range(14):
    a = pick.uniform(0, tau)
    d = pick.uniform(.06, .3)
    at = Vector((cos(a) * d, TALL - .006 + .02 * (d > .27), sin(a) * d))
    tone = mix(*PETALS[k % len(PETALS)], pick.uniform(.2, .8))
    tree.slab([(-.012, 0), (0, -.008), (.012, 0), (0, .01)], .002, at, tone, Matrix.Rotation(pi / 2, 4, "X") @ Matrix.Rotation(pick.uniform(0, pi), 4, "Z"),
              shade=(1, 1))

tree.export()
