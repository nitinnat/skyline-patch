from math import cos, sin, tau

from mathutils import Vector

from kit import IRON, Piece, lit, mix, rgb

# Beeswax candles poured at the workshop bench from the hive's own wax: three honey-gold pillars of different heights,
# rolled ridges round their sides and wax run down from their rims, standing in a forged iron tray on a sawn oak round.
# Each wick's flame is glass the game lights at dusk.
OAK = rgb(0x8a6440)
HEART = rgb(0xb48a5c)
RINGS = rgb(0x7a5636)
BARK = (rgb(0x4e3b2b), rgb(0x5e4834), rgb(0x463426))
WAX = rgb(0xd9a441)
PALE = rgb(0xedc66a)
WICK = rgb(0x2a2420)

candles = Piece(71606)
pick = candles.random

# The round: a short sawn log, barked round its side, its top showing the heart and the year rings.
top = .3
bark = []
for k, y in enumerate((-.01, .06, .16, .25, top - .012)):
    bark.append((.2 + pick.uniform(-.008, .008) + .012 * (k == 0), y, lit(pick.choice(BARK), .85 + .5 * y)))
candles.lathe(bark, (0, 0, 0), sides=14, smooth=False)
for k in range(14):
    a = tau * (k + pick.random()) / 14
    candles.tube([Vector((.205 * cos(a), .02, .205 * sin(a))), Vector((.207 * cos(a + .05), top - .03, .207 * sin(a + .05)))],
                 [.012, .008], lit(BARK[0], .8), sides=4)
candles.lathe([(.196, top - .012, OAK), (.19, top, lit(OAK, 1.05)), (.13, top + .002, RINGS), (.12, top + .003, HEART),
               (.07, top + .004, lit(HEART, 1.05)), (.06, top + .004, RINGS), (.02, top + .005, HEART)], (0, 0, 0), sides=14)

# The tray: a shallow forged dish with a rolled rim and a ring handle at one side.
dish = top + .005
candles.lathe([(.12, dish, IRON), (.15, dish + .022, lit(IRON, 1.15)), (.158, dish + .03, lit(IRON, 1.25)), (.152, dish + .034, IRON),
               (.14, dish + .016, lit(IRON, .85)), (0, dish + .012, lit(IRON, .9))], (0, 0, 0), sides=16, smooth=True)
handle = Vector((.17, dish + .028, 0))
candles.tube([handle + Vector((.032 * cos(tau * i / 10), 0, .032 * sin(tau * i / 10))) for i in range(11)], [.006] * 11,
             lit(IRON, 1.1), sides=5)

# The pillars: each a stack of rolled ridges, paler at the shoulder, with drips run down from the rim and a burnt wick.
floor = dish + .012
for (x, z), radius, tall in (((-.04, -.035), .055, .2), ((.055, -.01), .048, .145), ((-.005, .06), .044, .1)):
    at = Vector((x, floor, z))
    rings = []
    for k in range(int(tall / .012) + 1):
        y = min(tall, k * .012)
        ridge = radius + (.0035 if k % 2 else 0)
        rings.append((ridge, y, lit(mix(WAX, PALE, (y / tall) ** 2 * .6), .95 + .1 * (k % 2))))
    rings += [(radius - .006, tall + .004, PALE), (radius * .55, tall - .006, lit(WAX, .9)), (0, tall - .008, lit(WAX, .85))]
    candles.lathe(rings, at, sides=12)
    for d in range(4):
        a = tau * (d + pick.random() * .6) / 4
        run = pick.uniform(.25, .6) * tall
        out = Vector((cos(a), 0, sin(a)))
        candles.tube([at + out * (radius + .002) + Vector((0, tall + .002, 0)),
                      at + out * (radius + .005) + Vector((0, tall - run * .5, 0)),
                      at + out * (radius + .004) + Vector((0, tall - run, 0))], [.007, .006, .005], PALE, sides=5)
    wick = at + Vector((0, tall - .008, 0))
    candles.tube([wick, wick + Vector((.002, .026, 0))], [.003, .0025], WICK, sides=4)
    candles.flame(wick + Vector((0, .02, 0)), .07, (.004, -.002), .018, part="Lamp")

candles.export()
