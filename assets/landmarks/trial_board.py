from mathutils import Vector

from kit import Piece, lit, rgb, species

# The Tested First landmark: a slate board framed in oak on two posts, chalked with trial rows and ticks, over a
# strip of tilled soil where three young plants stand at different heights, each behind its own white label.
OAK = rgb(0x8a6844)
SLATE = rgb(0x3e464e)
CHALK = rgb(0xe8e6dc)
SOIL = (rgb(0x4a3424), rgb(0x6a4c34))
LABEL = rgb(0xeeeae0)
LEAVES = [(rgb(0x3f6b35), rgb(0x7fa65a)), (rgb(0x4e7a3a), rgb(0x9ab86a)), (rgb(0x557a48), rgb(0xa6bf86))]
HALF, FOOT, TOP = .3, .42, .9

board = Piece(57523)
pick = board.random

for x in (-HALF - .04, HALF + .04):
    board.board((.06, TOP + .04, .06), (x, (TOP + .04) / 2, -.18), OAK, bevel=.01, wobble=.006, shade=(.7, 1.05))
board.box((2 * HALF, TOP - FOOT, .025), (0, (TOP + FOOT) / 2, -.18), SLATE, shade=(.85, 1.05), spread=.03)
for y in (FOOT, TOP):
    board.board((2 * HALF + .14, .05, .04), (0, y, -.168), lit(OAK, 1.05), bevel=.008, wobble=.004)
board.board((2 * HALF + .2, .03, .09), (0, TOP + .04, -.17), lit(OAK, .95), bevel=.008, wobble=.003)

# The chalk: a header line, then three rows, each a name's worth of strokes and a tick.
front = -.18 + .0135


def chalk(x0, y0, x1, y1, width=.006):
    board.face([Vector((x0, y0 - width, front)), Vector((x1, y1 - width, front)), Vector((x1, y1 + width, front)),
                Vector((x0, y0 + width, front))], [lit(CHALK, pick.uniform(.85, 1))] * 4, weather=False)


chalk(-.22, .82, .18, .82, .008)
chalk(-.24, .79, .24, .79, .003)
for k, y in enumerate((.71, .62, .53)):
    x = -.22
    for n in range(pick.randint(3, 5)):
        length = pick.uniform(.025, .06)
        chalk(x, y, x + length, y + pick.uniform(-.004, .004))
        x += length + .02
    chalk(.14, y, .16, y - .02, .005)
    chalk(.16, y - .02, .21, y + .03, .005)

# The trial strip: a raised band of soil, and three plants at three heights, each with its label.
board.box((.82, .06, .3), (0, .03, .12), SOIL[0], bevel=.02, shade=(.7, 1.1), spread=.02)
for k in range(14):
    board.blob((pick.uniform(-.38, .38), .06, pick.uniform(.0, .24)), (.03, .012, .025), SOIL[1], sides=5, rings=2, lumps=.3)
for k, (x, tall) in enumerate(((-.26, .16), (0, .27), (.26, .38))):
    foot = Vector((x, .06, .12))
    dark, light = LEAVES[k]
    board.tube([foot, foot + Vector((0, tall, 0))], [.007, .005], dark, sides=5)
    for i in range(3 + 2 * k):
        height = tall * (.35 + .65 * i / (2 + 2 * k))
        board.leaf(foot + Vector((0, height, 0)), Vector((pick.uniform(.6, 1) * (1 if i % 2 else -1), .5, .4 * (i % 3 - 1))),
                   .1 + .035 * k, dark, light, outline=species.PEPPER if k != 1 else species.CITRUS, spokes=4, rings=1, width=.6, droop=.15)
    tag = Vector((x + .06, .06, .22))
    board.slab([(-.02, 0), (.02, 0), (.02, .09), (0, .105), (-.02, .09)], .006, tag, LABEL, shade=(.85, 1.05), spread=.02)
    board.face([tag + Vector((-.014, .06, .0035)), tag + Vector((.014, .06, .0035)), tag + Vector((.014, .066, .0035)),
                tag + Vector((-.014, .066, .0035))], [lit(SLATE, 1.2)] * 4, weather=False)

board.export()
