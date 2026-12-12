from math import cos, sin, tau

from mathutils import Vector

from kit import Room, borrow, decor, lit, rgb

glasshouse = borrow("glasshouse", "buildings/glasshouse.py").glasshouse

# The greenhouse's fittings, in the plan of `frontend/src/greenhouse/interior.ts`: one glasshouse 7 wide and 5 deep, its
# north wall at z = 0, the shell's brick knee wall CUT tall all round. Slatted benches run along the north, west and east
# walls with their slats' tops at BENCH_TOP, where the game sets the trays, so their tops stay clear. The pendants hang
# over the aisle at PENDANT_XS and the grow lights over the back bench at GROW_XS, both lit at dusk. The frame and its
# glass are the `Glazing` layer, which the game draws but never taps.
CUT = .5
EAVE, RIDGE = 2.45, 3.45
BENCH_TOP = .82
BENCH_DEEP = .95
BENCH_IN = .045 + BENCH_DEEP / 2
PENDANT_XS, PENDANT_Z = (2.3, 4.7), 2.5
GROW_XS = (1.85, 5.15)

SLAT = rgb(0xb98d5f)
WOOD = rgb(0xa07a52)
DARK = rgb(0x6e4c30)
IRON = rgb(0x3c3834)
SHADE = rgb(0x4f6a5c)
ALUMINIUM = rgb(0x9aa3a6)
BURLAP = rgb(0xb89a6a)
COMPOST = rgb(0x4a3426)
BUTT = rgb(0x5b6e64)
WATER = rgb(0x2e3a35)
WICKER = rgb(0x8a6a45)
LEAVES = (rgb(0x4f7a32), rgb(0x8fbf5a))
TRAILS = (rgb(0x5d8a44), rgb(0x9cc46a))
PACKETS = (rgb(0xd9534f), rgb(0xf2c230), rgb(0x6f9d4f), rgb(0x8e6bbf), rgb(0xe8873a))
species = decor.species

room = Room(4100)
pick = room.random


# A slatted bench `long` along x (or along z when not `along_x`) and `deep` across, centred at x, z: slats on bearers
# over four braced legs, and a slatted shelf below.
def bench(x, z, long, deep, along_x):
    def at(u, v, y):
        return (x + u, y, z + v) if along_x else (x + v, y, z + u)

    def size(u, h, v):
        return (u, h, v) if along_x else (v, h, u)

    slats = 5
    for k in range(slats):
        v = -deep / 2 + (k + .5) * deep / slats
        room.board(size(long, .035, deep / slats - .02), at(0, v, BENCH_TOP), lit(SLAT, 1 + pick.uniform(-.06, .06)), wobble=.002, bevel=.006,
                   spread=.03)
    for u in (-long / 2 + .05, long / 2 - .05) + ((0,) if long > 3 else ()):
        room.board(size(.06, .06, deep - .02), at(u, 0, BENCH_TOP - .048), DARK, wobble=0, bevel=.008)
        for v in (-deep / 2 + .05, deep / 2 - .05):
            room.board((.06, BENCH_TOP - .02, .06), at(u, v, (BENCH_TOP - .02) / 2), DARK, wobble=.003, bevel=.01)
        room.board(size(.04, .05, deep - .1), at(u, 0, .3), DARK, wobble=0, bevel=.006)
    for v in (-deep / 2 + .05, deep / 2 - .05):
        room.board(size(long - .06, .07, .03), at(0, v, BENCH_TOP - .055), DARK, wobble=.002, bevel=.008)
    for k in range(4):
        v = -deep / 2 + .1 + k * (deep - .2) / 3
        room.board(size(long - .12, .03, .16), at(0, v, .24), lit(WOOD, 1 + pick.uniform(-.06, .06)), wobble=.004, bevel=.006)


# A basket of trailing leaves hung on three chains from the roof: a wire bowl lined with moss, a mound of leaves and
# strands falling over its rim.
def basket(x, z):
    top, bowl = 2.68, 2.12
    for k in range(3):
        a = tau * k / 3
        room.rod((x, top, z), (x + .15 * cos(a), bowl + .1, z + .15 * sin(a)), .004, IRON, sides=4)
    room.lathe([(.05, bowl - .1, WICKER), (.12, bowl - .06, WICKER), (.16, bowl + .02, lit(WICKER, 1.1)), (.17, bowl + .1, lit(WICKER, 1.15)),
                (.15, bowl + .1, lit(WICKER, .6)), (.05, bowl + .06, lit(WICKER, .5))], (x, 0, z), sides=12)
    room.blob((x, bowl + .13, z), (.17, .1, .17), LEAVES[0], sides=10, rings=4, lumps=.18)
    for k in range(7):
        a = tau * k / 7 + pick.uniform(-.2, .2)
        rim = Vector((x + .16 * cos(a), bowl + .1, z + .16 * sin(a)))
        drop = pick.uniform(.22, .42)
        out = Vector((cos(a), 0, sin(a)))
        trail = [rim, rim + out * .05 - Vector((0, drop * .4, 0)), rim + out * .07 - Vector((0, drop, 0))]
        room.tube(trail, [.005] * 3, TRAILS[0], sides=3)
        for n in range(4):
            spot = trail[0].lerp(trail[2], (n + 1) / 4.5)
            room.leaf(spot, out + Vector((pick.uniform(-.5, .5), -.3, pick.uniform(-.5, .5))), .05 + pick.uniform(0, .015), *TRAILS,
                      outline=species.HEART, spokes=6, rings=2, width=.9, droop=.1)


# A shallow wooden box of seed packets standing on end, leaning towards +x.
def seed_box(x, y, z):
    room.board((.3, .02, .42), (x, y + .01, z), WOOD, wobble=0, bevel=.004)
    for side in (-1, 1):
        room.board((.3, .09, .018), (x, y + .045, z + side * .2), WOOD, wobble=0, bevel=.004)
        room.board((.018, .09, .42), (x + side * .14, y + .045, z), WOOD, wobble=0, bevel=.004)
    for k, color in enumerate(PACKETS):
        room.box((.15, .22, .012), (x - .08 + k * .04, y + .13, z + (.05 if k % 2 else -.05)), color,
                 spin=decor.turned("Y", tau / 4) @ decor.turned("X", -.12 - .04 * k), bevel=.002, spread=.04)
        room.box((.09, .07, .013), (x - .08 + k * .04 - .002, y + .17, z + (.05 if k % 2 else -.05)), lit(color, 1.6),
                 spin=decor.turned("Y", tau / 4) @ decor.turned("X", -.12 - .04 * k), spread=0)


# A wooden water butt on staves with iron hoops, full nearly to its brim.
def water_butt(x, z):
    rings = [(.24, 0, lit(BUTT, .8))]
    for t, swell in ((.04, .25), (.08, .262), (.1, .265), (.3, .27), (.34, .276), (.5, .282), (.66, .276), (.7, .27), (.9, .265), (.92, .262),
                     (.97, .255), (1, .25)):
        hoop = t in (.08, .34, .66, .92)
        rings.append((swell + (.006 if hoop else 0), .8 * t, IRON if hoop else lit(BUTT, .95 + .1 * t)))
    rings += [(.23, .8, lit(BUTT, .7)), (.23, .74, WATER), (.02, .74, WATER)]
    room.lathe(rings, (x, 0, z), sides=20)
    for k in range(10):
        a = tau * (k + .5) / 10
        room.box((.006, .7, .006), (x + .272 * cos(a), .42, z + .272 * sin(a)), lit(BUTT, .7), spread=0)


# A pendant over the aisle: its cord from the ridge and a shade the game lights at dusk.
def pendant(x, z):
    room.rod((x, RIDGE - .02, z), (x, 2.5, z), .006, IRON, sides=4)
    room.lathe([(.025, 2.5, SHADE), (.04, 2.48, SHADE), (.15, 2.36, lit(SHADE, 1.1)), (.16, 2.33, lit(SHADE, 1.2)), (.14, 2.34, lit(SHADE, .5))],
               (x, 0, z), sides=14, weather=False)
    room.lathe([(.06, 2.33, (1, 1, 1)), (.07, 2.4, (1, 1, 1)), (.02, 2.46, (1, 1, 1))], (x, 0, z), sides=12, part="Lamp", weather=False)


# A grow light over the back bench: an aluminium housing on two wires, its tube lit at dusk.
def grow_light(x):
    room.box((1.34, .04, .12), (x, 1.89, BENCH_IN), ALUMINIUM, bevel=.012, part="Gloss")
    room.box((1.3, .025, .08), (x, 1.857, BENCH_IN), (1, 1, 1), part="Lamp", weather=False)
    for end in (-.55, .55):
        room.rod((x + end, 1.91, BENCH_IN), (x + end, 2.68, BENCH_IN), .003, IRON, sides=4)


room.layer = "Glazing"
glasshouse(room, (3.5, 0, 2.5), 7.3, 5.3, CUT, EAVE, RIDGE, .3, 0, 1, 2.3, 0, cutaway=True)
room.layer = None
bench(3.5, BENCH_IN, 6.6, BENCH_DEEP, True)
for x in (BENCH_IN, 7 - BENCH_IN):
    bench(x, 2.7, 3.3, BENCH_DEEP, False)
for x, z in ((1.6, .44), (5.1, .42)):
    room.terracotta((x, .27, z), .13, stack=3)
for x, z, stack in ((1.0, 1.45, 3), (1.0, 3.05, 2), (6.0, 2.0, 4), (6.0, 3.45, 2)):
    room.terracotta((x, 0, z), .13, stack=stack)
room.crate((.42, 0, 4.64), (.62, .4, .5), WOOD)
seed_box(.42, .4, 4.64)
room.can((1.12, 0, 4.6))
room.sack((6.02, 0, 4.62), (.34, .5, .3), BURLAP, fill=COMPOST, turn=.3)
water_butt(6.6, 4.68)
for x in (.55, 6.45):
    basket(x, .55)
for x in PENDANT_XS:
    pendant(x, PENDANT_Z)
for x in GROW_XS:
    grow_light(x)
room.export()
