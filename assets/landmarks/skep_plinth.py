from math import cos, sin, tau

from mathutils import Vector

from kit import Piece, lit, mix, rgb, species

# The Pollinator Patch landmark: a straw skep on a dressed stone plinth, coiled from bands of straw stitched with
# bramble, a dark doorway at its foot and a slate landing board, with lavender and cornflowers round the plinth.
STONE = rgb(0xb2aa9a)
EDGE = rgb(0x948c7d)
STRAW = (rgb(0xc89a4a), rgb(0xe2bd6a))
BINDING = rgb(0x8a5a2a)
DOOR = rgb(0x231609)
SLATE = rgb(0x5b6670)
LEAF = (rgb(0x55704a), rgb(0x93a87e))
LAVENDER = (rgb(0x6c55a8), rgb(0x9d86d0))
CORNFLOWER = (rgb(0x3a62c8), rgb(0x6f92e8))
HEART = (rgb(0x2b2f6a), rgb(0x4a4f9a))
PLINTH = .62

skep = Piece(57503)
pick = skep.random

skep.box((.46, .08, .46), (0, .04, 0), EDGE, bevel=.015, shade=(.7, 1))
skep.box((.34, PLINTH - .16, .34), (0, (PLINTH - .16) / 2 + .08, 0), STONE, bevel=.012, shade=(.8, 1.05))
for y in (.24, .4):
    skep.box((.342, .006, .342), (0, y, 0), lit(EDGE, .8), spread=0)
skep.box((.42, .08, .42), (0, PLINTH - .04, 0), lit(STONE, 1.06), bevel=.018, shade=(.85, 1.1))

# The skep: stacked coils of straw, each a fat ring stitched round with binding, narrowing to a domed crown.
base = Vector((0, PLINTH, 0))
coils = [(.2, .0), (.205, .05), (.2, .1), (.19, .15), (.172, .195), (.148, .235), (.118, .27), (.083, .296), (.045, .312)]
for k, ((r0, y0), (r1, y1)) in enumerate(zip(coils, coils[1:])):
    straw = STRAW[k % 2]
    swell = (r0 + r1) / 2 + .012
    skep.band([(r0, y0, lit(straw, .78)), (swell, (y0 + y1) / 2, lit(straw, 1.08)), (r1, y1, lit(straw, .86))], base, sides=18, phase=.5 * (k % 2))
    for i in range(9):
        a = tau * (i + .5 * (k % 2)) / 9
        out = Vector((cos(a), 0, sin(a)))
        skep.face([base + out * (swell + .004) + Vector((0, (y0 + y1) / 2 - .014, 0)) + Vector((-out.z, 0, out.x)) * .004,
                   base + out * (swell + .004) + Vector((0, (y0 + y1) / 2 - .014, 0)) - Vector((-out.z, 0, out.x)) * .004,
                   base + out * (swell + .004) + Vector((0, (y0 + y1) / 2 + .014, 0)) - Vector((-out.z, 0, out.x)) * .004,
                   base + out * (swell + .004) + Vector((0, (y0 + y1) / 2 + .014, 0)) + Vector((-out.z, 0, out.x)) * .004],
                  [lit(BINDING, .85)] * 2 + [lit(BINDING, 1.1)] * 2)
skep.lathe([(.045, .312, STRAW[1]), (.03, .325, lit(STRAW[0], 1.05)), (.012, .332, STRAW[0])], base, sides=10)

door = base + Vector((0, .0, .205))
skep.face([door + Vector((-.045, .004, .002)), door + Vector((.045, .004, .002)), door + Vector((.03, .045, -.002)), door + Vector((-.03, .045, -.002))],
          [lit(DOOR, .8)] * 2 + [DOOR] * 2, weather=False)
skep.box((.16, .012, .08), base + Vector((0, .006, .23)), SLATE, bevel=.004, shade=(.8, 1.1))

# Planting round the plinth's foot: lavender spikes on grey stems at the back, cornflowers at the front.
for k in range(4):
    a = tau * k / 4 + .4 + pick.uniform(-.2, .2)
    at = Vector((.27 * cos(a), .0, .27 * sin(a) - .02))
    for i in range(5):
        skep.leaf(at, Vector((pick.uniform(-.4, .4), 1, pick.uniform(-.4, .4))), pick.uniform(.07, .1), *LEAF, outline=species.PEPPER,
                  spokes=4, rings=1, width=.3, droop=.1)
    if k % 2:
        for i in range(3):
            tip = at + Vector((pick.uniform(-.04, .04), pick.uniform(.18, .24), pick.uniform(-.04, .04)))
            skep.tube([at, tip], [.004, .003], LEAF[0], sides=4)
            for j in range(4):
                skep.blob(tip - Vector((0, .012 * j, 0)), (.01, .012, .01), lit(LAVENDER[j % 2], 1 - .05 * j), sides=5, rings=2, lumps=.15)
    else:
        for i in range(2):
            head = at + Vector((pick.uniform(-.03, .03), pick.uniform(.13, .17), pick.uniform(.0, .05)))
            skep.tube([at, head], [.004, .003], LEAF[0], sides=4)
            skep.flower(head, Vector((pick.uniform(-.3, .3), 1, .5)), .028, CORNFLOWER, HEART, petals=8, cup=.2, detail=1)

skep.export()
