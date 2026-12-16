from math import cos, sin, tau

from mathutils import Vector

from harvest import ring
from kit import Piece, lit, rgb, species

# The lived-in touches about the cottage, each a node of its own: a wreath for the door in each season's colours, its
# middle 1.2 up and facing +z; a coir doormat; a wooden planter by the door and what grows in it each season, standing
# on the ground; and a tile-long span of fairy lights strung along a yard fence at its posts' height, sagging a little,
# with two bulbs the game lights at dusk.
WOOD = (rgb(0x8f6238), rgb(0x7a512d))
SOIL = rgb(0x4a3426)
COIR = (rgb(0xb08a55), rgb(0x8a6a3e))
WIRE = rgb(0x3b3430)
STEM = rgb(0x4f8a3a)
SEASONS = {
    "Spring": {"leaves": [(rgb(0x5f9a3e), rgb(0x8fc462))], "accents": [rgb(c) for c in (0xf29bb8, 0xfaf4ea, 0xf6d04d)],
               "blooms": [(rgb(0xe87aa0), rgb(0xf8b8cc)), (rgb(0xf0c03a), rgb(0xf8e07a)), (rgb(0xf4eee0), rgb(0xfffaf0))]},
    "Summer": {"leaves": [(rgb(0x3f7f34), rgb(0x6aa84e))], "accents": [rgb(c) for c in (0xf6d04d, 0xfaf4ea)],
               "blooms": [(rgb(0xc8362f), rgb(0xe8645a)), (rgb(0xd9473f), rgb(0xf08070))]},
    "Autumn": {"leaves": [(rgb(0xa85a22), rgb(0xd98a3a)), (rgb(0x8a3a1c), rgb(0xc0602e)), (rgb(0xb88a2a), rgb(0xe0b84a)), (rgb(0x6a6a22), rgb(0x9a9a3a))],
               "accents": [rgb(c) for c in (0xe07b26, 0x7a2a1e)],
               "blooms": [(rgb(0xd0702a), rgb(0xf0a04a)), (rgb(0xc08a2a), rgb(0xe8c04a)), (rgb(0xa03a22), rgb(0xd0603a))]},
    "Winter": {"leaves": [(rgb(0x244a30), rgb(0x3f7048))], "accents": [rgb(0xc0392b)], "blooms": [(rgb(0xb02a22), rgb(0xd04034))]},
}
BOW = rgb(0xb3262a)
HEART = (rgb(0xd8a83a), rgb(0xf0d070))
WREATH_Y, POST_TOP, SAG = 1.2, .76, .07

kit = Piece(389)
pick = kit.random


def wreath(season, look):
    kit.layer = f"Wreath{season}"
    centre = Vector((0, WREATH_Y, 0))
    winter = season == "Winter"
    ring(kit, centre, (1, 0, 0), (0, 1, 0), .18, .036, lit(look["leaves"][0][0], .7), segments=18, sides=5)
    count = 60 if winter else 48
    for i in range(count):
        a = tau * i / count + pick.uniform(-.05, .05)
        r = .15 + (i % 3) * .03
        out = Vector((cos(a), sin(a), 0))
        at = centre + out * r + Vector((0, 0, .03 + (i % 3) * .01))
        forward = (Vector((-sin(a), cos(a), 0)) * (1 if i % 2 else -1) + out * pick.uniform(-.4, .4) + Vector((0, 0, .5))).normalized()
        dark, light = look["leaves"][i % len(look["leaves"])]
        if winter:
            kit.leaf(at, forward, pick.uniform(.07, .09), dark, light, outline=species.SEPAL, spokes=3, rings=1, width=.35, droop=.1)
        else:
            kit.leaf(at, forward, pick.uniform(.08, .11), dark, light, outline=species.CHERRY, spokes=3, rings=1, width=.75, droop=.15)
    for i in range(12):
        a = tau * i / 12 + .3
        r = .18 + (.015 if i % 2 else -.01)
        big = len(look["accents"]) > 2 and i % 3 == 0
        size = .03 if big else .02
        kit.blob(centre + Vector((cos(a) * r, sin(a) * r, .05)), (size, size, size * .8), look["accents"][i % len(look["accents"])], sides=6, rings=2,
                 lumps=.05)
    if winter:
        for side in (-1, 1):
            kit.blob(centre + Vector((side * .055, -.19, .06)), (.05, .03, .015), BOW, sides=7, rings=2, lumps=.05)
            kit.beam(centre + Vector((side * .03, -.2, .055)), centre + Vector((side * .06, -.29, .05)), (.03, .006), BOW, wobble=.02)
        kit.blob(centre + Vector((0, -.19, .065)), (.022, .022, .018), lit(BOW, .85), sides=6, rings=2, lumps=.05)


for season, look in SEASONS.items():
    wreath(season, look)

# The doormat: a coir mat in a darker woven border, its fibres catching the light in rows.
kit.layer = "Mat"
kit.box((.72, .02, .4), (0, .01, 0), COIR[1], bevel=.008, skip=("-y",), shade=(.85, 1))
for k in range(9):
    kit.box((.6, .006, .024), (0, .022, -.14 + k * .035), lit(COIR[0], 1 + .06 * sin(k * 2.3)), spread=.03, weather=False)

# The planter: a box of boards with a cap round its rim and soil inside.
kit.layer = "Planter"
for side in (-1, 1):
    kit.board((.42, .26, .03), (0, .13, side * .115), WOOD[0], bevel=.006, wobble=.006, skip=("-y",))
    kit.board((.03, .26, .2), (side * .195, .13, 0), WOOD[0], bevel=.006, wobble=.006, skip=("-y",))
    for x in (-.12, .12):
        kit.nail((x, .19, side * .131), (0, 0, side), .008)
    kit.board((.46, .04, .045), (0, .26, side * .1275), WOOD[1], bevel=.008, wobble=.004)
    kit.board((.045, .04, .21), (side * .2075, .26, 0), WOOD[1], bevel=.008, wobble=.004)
kit.box((.38, .02, .22), (0, .255, 0), SOIL, bevel=.006, weather=False)


# What grows in the planter, its foot on the soil at the origin: flowers on leafy stems, or a little evergreen hung
# with berries in winter.
def green(season, look):
    kit.layer = f"Green{season}"
    if season == "Winter":
        for r, h, y in ((.14, .2, 0), (.11, .18, .12), (.075, .14, .23), (.04, .1, .32)):
            kit.lathe([(r * .3, y, lit(rgb(0x244a30), .7)), (r, y + .03, rgb(0x2f5e3e)), (r * .8, y + h * .5, lit(rgb(0x3c6e48), 1.05)),
                       (.004, y + h, rgb(0x3c6e48))], (0, 0, 0), sides=9, weather=False)
        for i in range(9):
            a = i * 2.4
            y = .05 + i * .035
            r = .13 - y * .3
            kit.blob((cos(a) * r, y, sin(a) * r), (.014, .014, .014), look["blooms"][0][0], sides=5, rings=2, lumps=.05)
        return
    for i in range(7):
        x = -.15 + (i % 4) * .1 + (.05 if i >= 4 else 0)
        z = .04 if i >= 4 else -.04
        height = .12 + ((i * 37) % 5) * .015
        top = Vector((x * 1.15, height, z))
        kit.tube([(x, 0, z), (x * 1.1, height * .6, z), top], [.007, .006, .005], STEM, sides=4)
        for k in range(3):
            a = i * 1.3 + k * 2.1
            kit.leaf((x, .02 + k * .03, z), Vector((cos(a), .5, sin(a))), pick.uniform(.06, .08), *look["leaves"][0], outline=species.PEPPER,
                     spokes=3, rings=1, width=.9, droop=.2)
        petal = look["blooms"][i % len(look["blooms"])]
        kit.flower(top + Vector((0, .01, 0)), Vector((pick.uniform(-.3, .3), 1, pick.uniform(-.3, .3))), .055, petal, HEART, petals=7, cup=.3,
                   detail=1)


for season, look in SEASONS.items():
    green(season, look)


# Fairy lights: a tile-long span of wire, sagging between the posts it is tied to, with two bulbs in dark sockets.
def sag(x):
    t = x + .5
    return POST_TOP - SAG * 4 * t * (1 - t)


kit.layer = "Lights"
wire = [Vector((-.5 + k / 8, sag(-.5 + k / 8), 0)) for k in range(9)]
kit.tube(wire, [.005] * 9, WIRE, sides=4, flat=Vector((0, 0, 1)))
for x in (-.5, .5):
    kit.box((.018, .03, .03), (x, POST_TOP + .002, 0), lit(WIRE, 1.2), bevel=.004)
for x in (-.25, .25):
    socket = Vector((x, sag(x) - .018, 0))
    kit.lathe([(.011, 0, WIRE), (.012, .016, lit(WIRE, 1.2)), (.004, .02, WIRE)], socket, sides=6, smooth=False, weather=False)
    kit.lathe([(.001, -.07, (1, 1, 1)), (.02, -.06, (1, 1, 1)), (.03, -.035, (1, 1, 1)), (.026, -.01, (1, 1, 1)), (.012, 0, (1, 1, 1))], socket,
              sides=8, part="Lamp", weather=False)

kit.layer = None
kit.export()
