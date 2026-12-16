from math import cos, pi, sin, tau

from mathutils import Vector

from kit import IRON, Piece, lit, rgb, species

# A string of festoon lights between two posts, each post standing in a half-barrel planter of trailing flowers. The
# posts are square, chamfered and capped, with an arm at the top that carries the wire; the wire sags between them
# and eleven bulbs hang from it in black sockets. Each socket and its bulb swing together from the wire, and the bulbs
# are the `Light` glass the game lights at dusk, throwing a pool of light below.
OAK = [rgb(c) for c in (0x8f6440, 0x83593a, 0x9a6c46)]
HOOP = rgb(0x3a3634)
SOIL = rgb(0x4a3426)
WOOD = rgb(0x8a6a4a)
DARK = rgb(0x5e4430)
WIRE = rgb(0x24262a)
BULB = rgb(0xf3e6c4)
LEAVES = [rgb(c) for c in (0x4a7a3a, 0x3f6b35, 0x5b8a3a)]
IVY = (rgb(0x3a6a2e), rgb(0x7fae55))
BLOOMS = [(rgb(0xf4f0e6), rgb(0xfffaf0)), (rgb(0xe8a8a0), rgb(0xf6d0c8)), (rgb(0xf0c040), rgb(0xf8dc78))]
TOP, SPAN, SAG, POST = 2.0, .76, .32, .8
STAVES, TALL = 13, .22

lights = Piece(347)
pick = lights.random


def girth(y):
    return .15 + .02 * sin(pi * y / TALL / 1.6)


def sag(x):
    return TOP - .06 - SAG * (1 - (x / SPAN) ** 2)


for side in (-1, 1):
    centre = Vector((side * POST, 0, 0))

    # The half barrel: staves with dark seams, two hoops, and soil inside with flowers and ivy trailing over the rim.
    lights.lathe([(girth(0) - .008, 0, lit(OAK[0], .4)), (girth(TALL) - .008, TALL - .015, lit(OAK[0], .4))], centre, sides=STAVES)
    for k in range(STAVES):
        a0, a1 = tau * k / STAVES + .01, tau * (k + 1) / STAVES - .01
        tone = lights.tone(pick.choice(OAK), .05)
        rows = [(girth(y), y) for y in (0, .11, TALL)] + [(girth(TALL) - .02, TALL)]
        vertices = [centre + Vector((r * cos(a), y, r * sin(a))) for r, y in rows for a in (a0, a1)]
        lights.surface(vertices, [(2 * j + 1, 2 * j, 2 * j + 2, 2 * j + 3) for j in range(3)],
                       [lit(tone, .8 + .3 * v.y / TALL) for v in vertices], smooth=True)
    for y in (.04, .17):
        lights.band([(girth(y) + .004, y - .012, HOOP), (girth(y) + .006, y, lit(HOOP, 1.2)), (girth(y) + .004, y + .012, HOOP)], centre, sides=STAVES,
                    smooth=False)
    lights.lathe([(.14, TALL - .03, SOIL), (.001, TALL - .01, lit(SOIL, 1.1))], centre, sides=STAVES)
    lights.blob(centre + Vector((-side * .05, TALL + .04, .02)), (.09, .06, .09), LEAVES[1], sides=9, rings=3, lumps=.15)
    for k in range(26):
        a = pick.uniform(0, tau)
        d = pick.uniform(.03, .13)
        lights.leaf(centre + Vector((cos(a) * d, TALL + .01, sin(a) * d)), Vector((cos(a), pick.uniform(.4, 1), sin(a))), pick.uniform(.045, .06),
                    LEAVES[k % 3], lit(LEAVES[(k + 1) % 3], 1.4), part="Sway", outline=species.CHERRY, spokes=4, rings=1, width=1.2, droop=.25)
    for k in range(14):
        a = pick.uniform(0, tau)
        d = pick.uniform(.02, .13)
        lights.flower(centre + Vector((cos(a) * d, TALL + .06 + pick.uniform(0, .04), sin(a) * d)), Vector((cos(a) * .4, 1, sin(a) * .4)), .032,
                      BLOOMS[k % 3], (rgb(0xe8b82a), rgb(0xf4d050)), part="Sway", petals=5, cup=.25, detail=1)
    for turn in (.6, 2.3):
        a = turn + (side > 0) * pi
        out = Vector((cos(a), 0, sin(a)))
        path = [centre + out * .1 + Vector((0, TALL, 0)), centre + out * .17 + Vector((0, TALL + .01, 0)), centre + out * .19 + Vector((0, TALL - .1, 0)),
                centre + out * .2 + Vector((0, TALL - .19, 0))]
        lights.tube(path, [.004, .004, .003, .003], rgb(0x55542f), sides=3, part="Sway", flat=Vector((0, 1, 0)))
        for k in range(6):
            t = (k + .5) / 6
            at = path[min(int(t * 3), 2)].lerp(path[min(int(t * 3), 2) + 1], t * 3 - min(int(t * 3), 2))
            lights.leaf(at, out + Vector((0, pick.uniform(-.6, .2), 0)), .045, *IVY, part="Sway", outline=species.HEART, spokes=5, rings=1, width=.9, droop=.1)

    # The post, chamfered, with a pyramid cap and the arm that carries the wire.
    lights.board((.075, TOP, .075), centre + Vector((0, TOP / 2 + .05, 0)), WOOD, bevel=.012, wobble=.002, shade=(.8, 1.06))
    lights.lathe([(.055, TOP + .05, lit(WOOD, .9)), (.055, TOP + .07, WOOD), (.004, TOP + .1, lit(WOOD, 1.15))], centre, sides=4, smooth=False)
    lights.board((.17, .035, .035), centre + Vector((-side * .05, TOP - .04, 0)), DARK, bevel=.008, wobble=.002)
    lights.beam(centre + Vector((0, TOP - .2, 0)), centre + Vector((-side * .1, TOP - .06, 0)), (.025, .025), DARK, wobble=.002)
    lights.tube([centre + Vector((-side * .12, TOP - .04, 0)), centre + Vector((-side * .12, TOP - .07, 0)), Vector((side * SPAN, sag(side * SPAN), 0))],
                [.005] * 3, IRON, sides=4, flat=Vector((0, 0, 1)))

# The wire, sagging between the arms, and the bulbs hanging from it, each socket and bulb a pair that swings as one.
wire = [Vector((-SPAN + 2 * SPAN * k / 16, sag(-SPAN + 2 * SPAN * k / 16), 0)) for k in range(17)]
lights.tube(wire, [.005] * 17, WIRE, sides=4, flat=Vector((0, 0, 1)))
for k in range(1, 12):
    x = -SPAN + 2 * SPAN * k / 12
    hook = Vector((x, sag(x), 0))
    socket = hook - Vector((0, .048, 0))
    lights.lathe([(.014, 0, lit(WIRE, 1.2)), (.012, .003, WIRE), (.013, .032, lit(WIRE, 1.2)), (.006, .036, WIRE), (.006, .048, WIRE)], socket,
                 sides=6, part=f"Hang{k}", smooth=False)
    lights.lathe([(.001, 0, BULB), (.012, .004, BULB), (.028, .02, BULB), (.034, .05, BULB), (.026, .082, BULB), (.01, .1, BULB)],
                 socket - Vector((0, .1, 0)), sides=6, part=f"Light{k}", weather=False)

lights.export()
