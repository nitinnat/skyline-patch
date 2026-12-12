from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb, species

# A country mailbox on a weathered post: an arched sage tin box on an arm with a brace, its door and latch to the front
# and a red flag on its side, with a low clump of leaves and daisies swaying round the foot of the post.
WOOD = rgb(0x9b7a58)
TIN = rgb(0x5f7a68)
DOOR = rgb(0x6c8a76)
FLAG = rgb(0xb5583c)
BRASS = rgb(0xc9a868)
LEAF = (rgb(0x2f5a2c), rgb(0x5f8f40))
STEM = rgb(0x5b8a3a)
PETAL = (rgb(0xe8e2d4), rgb(0xfbf8f0))
HEART = (rgb(0xb07a12), rgb(0xf0c030))


def arch(half, rise, steps=8):
    return [(-half, 0), (half, 0)] + [(half * cos(pi * k / steps), rise + half * sin(pi * k / steps)) for k in range(steps + 1)]


box = Piece(309)
pick = box.random

box.board((.085, 1.0, .085), (0, .5, 0), WOOD, bevel=.014, skip=("-y",), wobble=.01, shade=(.62, 1.04))
box.board((.13, .035, .44), (0, .982, .02), lit(WOOD, 1.05), bevel=.01, wobble=.006)
box.beam((0, .76, .045), (0, .96, .19), (.045, .035), WOOD)
for z in (-.15, .19):
    box.nail((0, 1.0, z), (0, 1, 0), .007, IRON)

box.slab(arch(.1, .1), .42, (0, 1.0, .02), TIN, bevel=.01, shade=(.7, 1.12))
for z in (-.13, .02, .17):
    box.slab(arch(.104, .1, 8), .012, (0, .998, z), lit(TIN, .88), bevel=.003, shade=(.75, 1.05))
box.slab(arch(.106, .1), .014, (0, .996, .237), DOOR, bevel=.004, shade=(.78, 1.1))
box.tube([(0, 1.13, .244), (0, 1.13, .266)], [.012, .012], BRASS, sides=6, flat=Vector((0, 1, 0)))
box.tube([(-.08, .998, .243), (.08, .998, .243)], [.008, .008], lit(IRON, 1.2), sides=5, flat=Vector((0, 0, 1)))

flag = Matrix.Translation((.112, 1.08, .06)) @ Matrix.Rotation(-.1, 4, "Z")
box.tube([(.1, 1.08, .06), (.118, 1.08, .06)], [.012, .012], IRON, sides=6, flat=Vector((0, 1, 0)))
box.box((.012, .2, .022), flag @ Vector((.008, .08, 0)), FLAG, flag.to_3x3(), bevel=.003)
box.slab([(0, 0), (.1, 0), (.1, .07), (0, .07)], .012, flag @ Vector((.008, .13, 0)), FLAG, flag.to_3x3().to_4x4() @ Matrix.Rotation(pi / 2, 4, "Y"),
         bevel=.003, shade=(.85, 1.1))

for k in range(14):
    outer = k % 2
    a = tau * k / 14 + pick.uniform(-.12, .12)
    base = Vector((cos(a) * .05, .005, sin(a) * .05))
    rise = pick.uniform(.5, .7) if outer else pick.uniform(.75, .95)
    box.leaf(base, Vector((cos(a), rise, sin(a))), pick.uniform(.18, .21) if outer else pick.uniform(.14, .16), *LEAF, part="Sway",
             outline=species.BROAD, spokes=6, rings=2, width=1.2, droop=.12)
for k in range(7):
    a = .35 + (pi - .7) * k / 6 + pick.uniform(-.15, .15)
    r = pick.uniform(.08, .12)
    foot = Vector((cos(a) * .05, .02, sin(a) * .05))
    head = Vector((cos(a) * r, .14 + pick.uniform(0, .06) + (.09 if k % 3 == 1 else 0), sin(a) * r))
    box.tube([foot, (foot + head) / 2, head], [.004, .0035, .003], STEM, sides=4, part="Sway")
    box.flower(head, Vector((cos(a) * .5, 1, sin(a) * .5)), .045, PETAL, HEART, part="Sway", petals=9, width=.45, cup=.1, detail=1)

box.export()
