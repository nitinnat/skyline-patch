from math import cos, sin, tau

from mathutils import Vector

from kit import IRON, Piece, lit, rgb, species

# A framed beehive on a timber stand: a bottom board whose landing board runs out to the front, two deep brood boxes
# and a shallow honey super painted in the soft colours keepers use to tell boxes apart, each with a dark hand hold cut
# into its face, and a telescoping cover with a galvanised top held down by a brick. The entrance is a dark slot over
# the landing board. White clover grows round the stand's feet, low enough that it does not stir.
TIMBER = rgb(0x8a6646)
BOXES = (rgb(0xf2dc96), rgb(0xb9cfa8), rgb(0xf3ead6))
HOLD = rgb(0x5a4632)
SLOT = rgb(0x1c130b)
ZINC = rgb(0xa9b0b4)
BRICK = rgb(0xa4553d)
LEAF = (rgb(0x3f6b35), rgb(0x7aa257))
CLOVER = (rgb(0xe9e4d6), rgb(0xfbf8f0))
HEART = (rgb(0xd8c9a8), rgb(0xf0e6cc))
WIDE, DEEP = .5, .62
LEGS = .3

hive = Piece(48211)
pick = hive.random

# The stand: four posts and two rails along the sides, the hive sitting a little back so the landing board clears it.
for x in (-1, 1):
    for z in (-1, 1):
        hive.board((.06, LEGS, .06), (x * (WIDE / 2 - .02), LEGS / 2, z * (DEEP / 2 - .02)), TIMBER, bevel=.01, wobble=.01, shade=(.7, 1))
    hive.board((.06, .07, DEEP + .1), (x * (WIDE / 2 - .02), LEGS - .035, 0), lit(TIMBER, 1.05), bevel=.01, wobble=.006)
hive.board((WIDE + .02, .04, .06), (0, LEGS * .4, 0), lit(TIMBER, .9), bevel=.008, wobble=.01)

# The bottom board, and its landing board sloping a touch down to the front.
y = LEGS
hive.box((WIDE, .05, DEEP), (0, y + .025, 0), lit(TIMBER, 1.12), bevel=.008, shade=(.85, 1.05))
hive.board((WIDE - .04, .02, .13), (0, y + .02, DEEP / 2 + .06), lit(TIMBER, 1.18), bevel=.005, wobble=.01, shade=(.9, 1.1))
y += .05


def box(tall, color, entrance=False):
    global y
    hive.box((WIDE, tall, DEEP), (0, y + tall / 2, 0), color, bevel=.007, shade=(.86, 1.06))
    for side in (1, -1):
        hive.box((WIDE + .004, .008, .008), (0, y + tall - .004, side * (DEEP / 2)), lit(color, 1.1), spread=0)
    high, hold = y + tall * .64, min(.045, tall * .3)
    for side in (1, -1):
        hive.box((.13, hold, .01), (0, high, side * (DEEP / 2 + .002)), HOLD, weather=False, spread=.02)
        hive.box((.01, hold, .13), (side * (WIDE / 2 + .002), high, 0), HOLD, weather=False, spread=.02)
    if entrance:
        hive.box((WIDE - .14, .022, .012), (0, y + .012, DEEP / 2 + .004), SLOT, weather=False, spread=0)
        hive.box((.07, .022, .014), (-(WIDE - .14) / 2 - .03, y + .012, DEEP / 2 + .006), lit(TIMBER, 1.1), bevel=.003)
        hive.box((.07, .022, .014), ((WIDE - .14) / 2 + .03, y + .012, DEEP / 2 + .006), lit(TIMBER, 1.1), bevel=.003)
    y += tall


box(.24, BOXES[0], entrance=True)
box(.24, BOXES[1])
box(.15, BOXES[2])

# The cover: a lip hanging over the top box's edges and a galvanised sheet folded over it, a brick on top.
hive.box((WIDE + .05, .07, DEEP + .05), (0, y + .025, 0), lit(BOXES[2], .95), bevel=.006, shade=(.85, 1.02))
hive.box((WIDE + .062, .014, DEEP + .062), (0, y + .064, 0), ZINC, bevel=.004, shade=(.9, 1.15), spread=.03)
for side in (1, -1):
    hive.box((WIDE + .064, .03, .006), (0, y + .05, side * (DEEP / 2 + .031)), lit(ZINC, .9), spread=.02)
    hive.box((.006, .03, DEEP + .064), (side * (WIDE / 2 + .031), y + .05, 0), lit(ZINC, .85), spread=.02)
for x in (-.18, .18):
    for z in (-.25, .25):
        hive.nail((x, y + .072, z), (0, 1, 0), .006, IRON)
hive.box((.2, .055, .1), (.06, y + .1, -.08), BRICK, bevel=.01, shade=(.8, 1.08), spread=.08)

# White clover round the feet: trefoil leaves low to the ground and round pale heads on short stems.
for k in range(7):
    a = tau * k / 7 + .3
    base = Vector((cos(a) * (WIDE / 2 + .08), .01, sin(a) * (DEEP / 2 + .06)))
    for i in range(3):
        b = tau * i / 3 + a
        hive.leaf(base, Vector((cos(b), .45, sin(b))), pick.uniform(.045, .06), *LEAF, outline=species.PEPPER,
                  spokes=4, rings=1, width=.7, droop=.05)
    if k % 2 == 0:
        head = base + Vector((pick.uniform(-.015, .015), pick.uniform(.08, .11), pick.uniform(-.015, .015)))
        hive.tube([base, head], [.004, .003], LEAF[0], sides=4)
        hive.blob(head, (.022, .02, .022), CLOVER[1], sides=7, rings=3, lumps=.2)

hive.export()
