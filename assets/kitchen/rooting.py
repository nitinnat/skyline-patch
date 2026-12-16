from math import cos, pi, sin, tau

from mathutils import Vector

from kit import Piece, lit, plants, rgb, species
from decor_kit import zup

# The jars a cutting roots in on the kitchen windowsill, each standing on the sill at the origin with its open top up: a
# jam jar, a tumbler and a little milk bottle, each under a node named for it. The glass is glazed `Gloss`, paler above
# the water line than below it, and the water shows at the top of a wide jar. The cutting's stem and leaves are the
# `Fill`, drawn in greys the game tints with the colour of the plant's leaves. Each is made at hand size and grown by
# GROW to read on the sill across the room.
rooting = Piece(633)
GROW = 1.4
rooting.warp = lambda p: p * GROW
FILL = (.93, .93, .93)
GLASS = rgb(0xe3ece6)
WATER = rgb(0xa9c9c4)


# Glass `rings` of (radius, height) up its outside, over its lip and down its inside to the water at `wet`, whose
# surface closes in round the stem: the glass below the water line is the water's colour seen through it.
def glass(rings, wet, sides=18):
    profile = []
    for k, (r, y) in enumerate(rings):
        under = y < wet
        profile.append((r, y, lit(WATER if under else GLASS, .86 + .2 * k / len(rings))))
    top, lip = rings[-1][1], rings[-1][0]
    profile += [(lip - .004, top, lit(GLASS, 1.12)), (lip - .005, wet + .004, lit(GLASS, .92)), (lip - .005, wet, lit(WATER, 1.05)),
                (.006, wet, lit(WATER, .9))]
    rooting.lathe(profile, (0, 0, 0), sides=sides, part="Gloss")


def leaf(at, forward, length, outline, width=1., droop=.1):
    plant = plants.Plant()
    sculptor = species.Sculptor(plant, rooting.random.randrange(1 << 30))
    sculptor.leaf(zup(at), zup(forward), length, outline, species.leaf_paint(sculptor, lit(FILL, .6), FILL), width=width, spokes=6, rings=2,
                  fold=.05, droop=droop, hint=zup(Vector((0, 1, 0))))
    points = [Vector((v.x, v.z, -v.y)) for v in plant.vertices]
    for faces in (plant.faces, [face[::-1] for face in plant.faces]):
        rooting.surface(points, faces, plant.pigments, "Fill", smooth=True, weather=False)


# A cutting stood in the water from `foot` to `tip`, leaning as it rests on the lip, with `pairs` of leaves up its top
# half, each pair turned a quarter from the last, and a small pair folded at its tip.
def cutting(foot, tip, pairs, length, outline, width=1.):
    foot, tip = Vector(foot), Vector(tip)
    bend = (foot + tip) / 2 + Vector((.008, 0, -.006))
    stem = [foot, foot.lerp(bend, .5), bend, bend.lerp(tip, .5), tip]
    rooting.tube(stem, [.0032, .0032, .003, .0026, .002], lit(FILL, .72), sides=5, part="Fill")
    for n in range(pairs):
        t = .55 + .4 * n / max(1, pairs - 1)
        at = bend.lerp(tip, (t - .5) * 2)
        turn = rooting.random.uniform(0, tau) + n * pi / 2
        for side in (0, pi):
            out = Vector((cos(turn + side), .55 + .1 * n, sin(turn + side))).normalized()
            leaf(at, out, length * (1 - .18 * n), outline, width)
    up = (tip - bend).normalized()
    for side in (-1, 1):
        leaf(tip, (up + Vector((side * .35, 0, .1))).normalized(), length * .3, outline, width, droop=.02)


# The jam jar: squat and straight-sided, a thread moulded round its open neck.
rooting.layer = "Jam"
R, TALL, WET = .04, .1, .068
glass([(R * .86, 0), (R, .006), (R * 1.01, .07), (R * .98, .08), (R * .9, .086), (R * .9, TALL - .008), (R * .92, TALL - .004),
       (R * .9, TALL)], WET)
for y in (TALL - .016, TALL - .024):
    rooting.band([(R * .91, y - .002, lit(GLASS, 1.08)), (R * .92, y, GLASS), (R * .91, y + .002, lit(GLASS, .9))], (0, 0, 0), sides=18,
                 part="Gloss")
cutting((.004, .012, 0), (-.03, .21, .012), 3, .075, species.PEPPER, width=1.5)

# The tumbler: a plain drinking glass flaring a little to its rim.
rooting.layer = "Tumbler"
R, TALL, WET = .033, .115, .08
glass([(R * .9, 0), (R, .008), (R * 1.04, .04), (R * 1.13, TALL - .004), (R * 1.14, TALL)], WET)
rooting.lathe([(R * .9, .002, lit(GLASS, .8)), (R * .7, .012, lit(WATER, .85)), (.004, .013, lit(WATER, .8))], (0, 0, 0), sides=18,
              part="Gloss")
cutting((-.003, .016, .002), (.03, .23, -.008), 4, .06, species.CITRUS, width=1.3)

# The milk bottle: round-shouldered, its narrow neck holding the cutting upright.
rooting.layer = "Bottle"
R, TALL = .032, .16
rooting.lathe([(R * .86, 0, lit(WATER, .8)), (R, .006, WATER), (R * 1.01, .08, lit(WATER, 1.04)), (R * .96, .1, lit(WATER, .96)),
               (R * .72, .118, lit(GLASS, .98)), (R * .5, .13, GLASS), (R * .48, TALL - .01, lit(GLASS, 1.05)), (R * .56, TALL - .006, GLASS),
               (R * .56, TALL, lit(GLASS, 1.12)), (R * .42, TALL, lit(GLASS, .8)), (R * .4, TALL - .02, lit(WATER, .7)), (.004, TALL - .02, lit(WATER, .7))],
              (0, 0, 0), sides=16, part="Gloss")
cutting((0, .03, 0), (.012, .26, .02), 3, .07, species.BROAD, width=1.1)

rooting.export()
