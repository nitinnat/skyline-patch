from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb

# A slatted wooden crate of citrus picked this morning: pale pine slats nailed to corner posts, a paper label on its
# front, oranges heaped above the rim with a few lemons on top and two sprigs of leaves, and two fruit rolled into the
# grass in front.
PINE = rgb(0xd1a26e)
POST = rgb(0xa7774a)
ORANGES = [rgb(c) for c in (0xf08a24, 0xf39a2c, 0xe87c1e)]
LEMON = rgb(0xf2d33c)
LEAF = rgb(0x3f6b35)
STALK = rgb(0x4a3a26)
PAPER = rgb(0xf1e6cc)
INK = rgb(0x3f6b35)
W, H, D = .52, .28, .38

crate = Piece(332)
pick = crate.random

crate.board((W - .02, .02, D - .02), (0, .015, 0), POST, bevel=.006, wobble=.004)
for y in (.05, .14, .23):
    for side in (-1, 1):
        crate.board((W, .07, .018), (0, y, side * D / 2), PINE, bevel=.006, wobble=.006, shade=(.85, 1.06))
        crate.board((.018, .07, D - .02), (side * W / 2, y, 0), lit(PINE, .95), bevel=.006, wobble=.006, shade=(.85, 1.06))
        for x in (-W / 2 + .02, W / 2 - .02):
            crate.nail((x, y, side * (D / 2 + .01)), (0, 0, side), .006, IRON)
for x in (-1, 1):
    for z in (-1, 1):
        crate.board((.04, H, .04), (x * (W / 2 - .03), H / 2, z * (D / 2 - .03)), POST, bevel=.008, wobble=.004)

# The label: a paper square with a ring and a leaf printed on it.
label = Vector((0, .14, D / 2 + .0105))
crate.face([label + Vector(p) for p in ((-.08, -.03, 0), (.08, -.03, 0), (.08, .03, 0), (-.08, .03, 0))], [lit(PAPER, .95)] * 2 + [PAPER] * 2, weather=False)
dot = [label + Vector((.022 * cos(tau * k / 10), .022 * sin(tau * k / 10), .001)) for k in range(10)]
crate.face(dot, [ORANGES[0]] * 10, weather=False)
crate.face([label + Vector(p) for p in ((.003, .02, .0012), (.03, .032, .0012), (.012, .016, .0012))], [INK] * 3, weather=False)


def fruit(at, radii, color):
    crate.blob(at, radii, lit(color, pick.uniform(.94, 1.06)), sides=11, rings=6, lumps=.02)
    crate.nail(Vector(at) + Vector((0, radii[1] - .001, 0)), (0, 1, 0), .006, STALK)


for i in range(12):
    x = ((i % 4) - 1.5) * .118 + pick.uniform(-.01, .01)
    z = (i // 4 - 1) * .112 + pick.uniform(-.01, .01)
    fruit((x, .275 + pick.uniform(-.008, .008), z), (.06, .056, .06), ORANGES[i % 3])
for x, z in ((-.06, -.05), (.06, -.04), (0, .06), (.13, .05), (-.12, .06)):
    fruit((x, .34, z), (.058, .054, .058), ORANGES[int(x * 100) % 3])
for x, z in ((-.17, -.06), (-.1, .02), (.17, -.02)):
    crate.blob((x, .35, z), (.066, .05, .05), lit(LEMON, pick.uniform(.95, 1.05)), sides=10, rings=5, lumps=.02)

# Two sprigs, each a short stalk with a pair of glossy leaves.
for at, turn in (((.04, .4, .01), .4), ((-.1, .395, -.02), 2.4)):
    at = Vector(at)
    for k, side in enumerate((-1, 1)):
        spin = Matrix.Rotation(turn + side * .5, 4, "Y") @ Matrix.Rotation(pi / 2 - .15, 4, "X")
        crate.slab([(-.017, 0), (-.019, .03), (-.008, .055), (0, .062), (.008, .055), (.019, .03), (.017, 0), (0, -.008)], .004,
                   at + Vector((side * .01, 0, 0)), lit(LEAF, 1 + .1 * k), spin, shade=(.8, 1.2))
    crate.nail(at + Vector((0, .006, 0)), (0, 1, 0), .007, STALK)

fruit((.18, .055, .3), (.056, .053, .056), ORANGES[1])
crate.blob((-.2, .05, .28), (.064, .048, .048), LEMON, sides=10, rings=5, lumps=.02)

crate.export()
