from math import cos, sin, tau

from mathutils import Vector

from kit import IRON, Piece, lit, rgb, species

# The Wild Acre landmark: an oak step stile in a short run of post-and-rail, the tread worn pale where boots cross it,
# standing in a tuft of meadow grass with purple coneflowers and yellow daisies grown up through the rails.
OAK = rgb(0x8c6a46)
GREY = rgb(0x9a8f80)
TREAD = rgb(0xb59b74)
GRASS = (rgb(0x5d7a3c), rgb(0xa3b866))
STRAW = (rgb(0x9c8a4a), rgb(0xcbbd7a))
CONE = (rgb(0x9a4a8a), rgb(0xc77ab8))
GOLD = (rgb(0xd99a1a), rgb(0xf2c444))
BOSS = (rgb(0x3a2412), rgb(0x6a4422))
HALF, TALL = .4, .78

stile = Piece(57521)
pick = stile.random

for x in (-HALF, 0, HALF):
    top = TALL + (.06 if x == 0 else 0)
    stile.board((.075, top, .075), (x, top / 2, 0), OAK if x else lit(OAK, .92), bevel=.012, wobble=.008, shade=(.7, 1.05))
    stile.lathe([(.05, 0, lit(GREY, 1.1)), (.032, .03, GREY), (.004, .045, lit(GREY, .9))], (x, top, 0), sides=6, smooth=False)
for y in (.28, .5, .72):
    stile.beam((-HALF, y, -.045), (HALF, y + pick.uniform(-.015, .015), -.045), (.06, .03), lit(OAK, 1.05), wobble=.006)
    for x in (-HALF, HALF):
        stile.nail((x, y, -.062), (0, 0, -1), .008, IRON)

# The step: a tread on two stubs either side of the rails, its middle worn pale.
for z in (-1, 1):
    stile.board((.05, .26, .05), (-.2, .13, z * .16), lit(OAK, .9), bevel=.008, wobble=.01)
    stile.board((.34, .035, .14), (-.2, .275, z * .12), TREAD, bevel=.008, wobble=.006, shade=(.85, 1.15))
    stile.face([Vector((-.3, .294, z * .12 - .05)), Vector((-.1, .294, z * .12 - .05)), Vector((-.1, .294, z * .12 + .05)),
                Vector((-.3, .294, z * .12 + .05))], [lit(TREAD, 1.25)] * 4)

# Meadow at the foot: grass blades in clumps, coneflowers with drooping petals and daisies with dark bosses.
for k in range(10):
    a = tau * k / 10 + pick.uniform(-.2, .2)
    at = Vector((.38 * cos(a), 0, .3 * sin(a)))
    colours = GRASS if k % 3 else STRAW
    for i in range(7):
        stile.leaf(at, Vector((pick.uniform(-.35, .35), 1, pick.uniform(-.35, .35))), pick.uniform(.18, .3), *colours,
                   outline=species.PEPPER, spokes=3, rings=1, width=.3, droop=.3)
for k, (x, z) in enumerate(((.26, .18), (.12, .24), (-.34, .2), (.32, -.16), (-.12, .27), (.2, .08), (-.3, -.18))):
    head = Vector((x, pick.uniform(.4, .58), z))
    stile.tube([(x, 0, z), head], [.006, .005], GRASS[0], sides=4)
    stile.leaf(Vector((x, .12, z)), Vector((pick.uniform(-1, 1), .4, .6)), .09, *GRASS, spokes=3, rings=1, width=.5, droop=.2)
    if k % 2:
        stile.flower(head, Vector((0, 1, .6)), .055, CONE, BOSS, petals=12, cup=-.35, detail=1)
    else:
        stile.flower(head, Vector((0, 1, .6)), .05, GOLD, BOSS, petals=13, cup=-.1, detail=1)

stile.export()
