from math import cos, pi, sin

from mathutils import Vector

from kit import BRASS, CREAM, FLOOR, IRON, PINE, Piece, SAGE, WALNUT, lit, rgb, spun

# A butcher's block on a pine stand: a thick top of end-grain maple blocks, square legs pegged to deep aprons with a
# drawer in the front one, and a slatted shelf below holding a basket of onions and squash and two folded cloths. A
# tea towel hangs over an iron rail at one end; on top are a walnut board with a loaf and a bread knife, and a
# stoneware bowl of lemons.
block = Piece(447_7)
W, D, TOP = .8, .6, .9
THICK = .1
UNDER = TOP - THICK
MAPLE = [rgb(c) for c in (0xc89a66, 0xc08f5d, 0xcfa26e, 0xc49562)]
LX, LZ = W / 2 - .06, D / 2 - .06

COLS, ROWS = 8, 6
for i in range(COLS):
    for j in range(ROWS):
        block.box((W / COLS - .001, THICK, D / ROWS - .001), (-W / 2 + (i + .5) * W / COLS, TOP - THICK / 2, -D / 2 + (j + .5) * D / ROWS),
                  MAPLE[(i * 3 + j * 5 + i * j) % 4], bevel=.0025, skip=("-y",), shade=(.9, 1.04), spread=.02)
block.box((W - .02, .02, D - .02), (0, UNDER + .004, 0), lit(MAPLE[1], .7), spread=0, skip=("+y",))

for x in (-1, 1):
    for z in (-1, 1):
        block.box((.07, UNDER - FLOOR + .01, .07), (x * LX, (UNDER + FLOOR - .01) / 2, z * LZ), PINE, bevel=.012, shade=(.84, 1.04))
    block.nail((x * LX, UNDER - .06, LZ + .036), (0, 0, 1), .007, lit(PINE, .55))
    block.box((.026, .11, 2 * LZ), (x * LX, UNDER - .06, 0), lit(PINE, .9), bevel=.007, shade=(.88, 1.02))
    block.box((.03, .04, 2 * LZ), (x * LX, .2, 0), lit(PINE, .86), bevel=.007)
for z in (-1, 1):
    block.box((2 * LX, .11, .026), (0, UNDER - .06, z * LZ), lit(PINE, .9), bevel=.007, shade=(.88, 1.02))
block.front(-.17, UNDER - .1, .17, UNDER - .02, LZ + .013, PINE, rail=.018)
block.knob(0, UNDER - .06, LZ + .049, BRASS, .02)
for k in range(5):
    block.box((2 * LX + .03, .02, .084), (0, .23, (k - 2) * .1), lit(PINE, .96 + .05 * (k % 2)), bevel=.005, spread=.04)
SHELF = .24


# Onions and squash heaped in a basket whose inside is `w` by `d` about x, z, from `y` up, each with a dry stalk.
def produce(x, y, z, w, d):
    for k, (dx, dz, r, color) in enumerate(((-.3, -.2, .05, 0xc9874a), (.05, -.25, .055, 0xd9a35c), (.3, -.1, .05, 0xb9733f), (-.15, .22, .06, 0xe0b25a),
                                            (.2, .25, .05, 0xc9874a), (-.32, .05, .045, 0x9a5a7a))):
        at = Vector((x + dx * w, y + r * .6, z + dz * d))
        block.blob(at, (r, r * (.82 if k % 2 else 1.05), r), rgb(color), lumps=.04)
        block.lathe([(.008, at.y + r * .7, rgb(0x8a6a3a)), (.004, at.y + r * 1.25, rgb(0x6a5a34))], (at.x, 0, at.z), sides=5)


block.basket((-.15, SHELF, 0), (.32, .15, .26), rgb(0xb8966a), fill=produce)
for k, color in enumerate((CREAM, SAGE)):
    block.cushion((.22, .03, .26), (.22, SHELF + .017 + k * .029, .01), color, spun(.06 * k - .03), round=.012, puff=.004)

RAIL = Vector((W / 2 + .03, UNDER - .045))
block.tube([(RAIL.x, RAIL.y, -LZ), (RAIL.x, RAIL.y, LZ)], [.007, .007], IRON, sides=6, part="Gloss", flat=Vector((1, 0, 0)))
for z in (-LZ, LZ):
    block.tube([(RAIL.x - .035, RAIL.y, z), (RAIL.x + .002, RAIL.y, z)], [.006, .006], IRON, sides=5, part="Gloss")
towel = [Vector((RAIL.x - .013, RAIL.y - .2)), Vector((RAIL.x - .012, RAIL.y - .06))]
towel += [RAIL + .012 * Vector((cos(a), sin(a))) for a in (pi * .8, pi * .5, pi * .2)]
towel += [Vector((RAIL.x + .014, RAIL.y - .1)), Vector((RAIL.x + .015, RAIL.y - .33))]
block.throw(towel, RAIL, -.1, .12, lit(CREAM, .98), cols=8)
for y in (-.3, -.275):
    block.box((.002, .012, .215), (RAIL.x + .0165, RAIL.y + y, .01), rgb(0xb0604a), spread=0, skip=("-x",))

board = Vector((.15, TOP + .012, .05))
turn = spun(.22)
block.box((.36, .024, .25), board, WALNUT, turn, bevel=.007, shade=(.92, 1.08))
loaf = board + turn.to_3x3() @ Vector((-.03, .05, -.02))
CRUST = rgb(0xc08a4c)
block.blob(loaf, (.12, .052, .075), CRUST, sides=12, rings=5, lumps=.035)
for k in range(3):
    block.box((.012, .004, .07), loaf + turn.to_3x3() @ Vector(((k - 1) * .055, .047 - .006 * abs(k - 1), 0)), lit(CRUST, 1.4), turn @ spun(.5),
              spread=0, skip=("-y",))
knife = board + turn.to_3x3() @ Vector((.02, .016, .095))
block.box((.17, .003, .022), knife + turn.to_3x3() @ Vector((.03, 0, 0)), rgb(0xc9cfd0), turn, part="Gloss", spread=0)
block.box((.09, .014, .022), knife + turn.to_3x3() @ Vector((-.1, .003, 0)), lit(WALNUT, .7), turn, bevel=.005, spread=0)

BOWL = rgb(0xdfe6e3)
bowl = Vector((-.22, 0, -.12))
block.lathe([(.04, TOP, lit(BOWL, .8)), (.05, TOP + .008, BOWL), (.095, TOP + .055, lit(BOWL, 1.04)), (.105, TOP + .085, BOWL),
             (.097, TOP + .085, rgb(0x6f8fa8)), (.08, TOP + .05, lit(BOWL, .8)), (.02, TOP + .03, lit(BOWL, .7))], bowl, sides=18, part="Gloss")
for k in range(4):
    a = k * 2.1
    block.blob(bowl + Vector((.04 * cos(a) * (k < 3), TOP + .075 + .03 * (k == 3), .04 * sin(a) * (k < 3))), (.04, .032, .032), rgb(0xe6c64f),
               lumps=.03)

block.export()
