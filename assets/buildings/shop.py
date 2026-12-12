from math import atan2, pi, sin

from mathutils import Vector

from kit import UP, Building, Wall, lit, rgb

W, D = 4.7, 2.4
HW, HD = W / 2, D / 2
BASE, EAVE, RISE = .22, 3.02, 1.2
RIDGE = EAVE + RISE
OVERHANG, GABLE = .28, .22
LAP = .2

WALL = rgb(0x86b8ae)
TRIM = rgb(0xf1e7d2)
DOOR = rgb(0x6b4a36)
BRASS = rgb(0xe3c36b)
IRON = rgb(0x34383c)
BOARD = rgb(0x6b4a2f)
PLANTER = rgb(0x8a6446)
CLAY = rgb(0xc0704a)
BRICKS = (rgb(0xa8553f), rgb(0x96493a))
BOX = rgb(0x416f3e)
STRIPES = (rgb(0xc9574c), rgb(0xf6ecd8))
STONES = [rgb(c) for c in (0xa39d92, 0x8f8a80, 0xb7b1a5, 0x827d74)]
SHINGLES = [rgb(c) for c in (0x4f5d80, 0x465478, 0x596789, 0x535f7c)]



# An old roof: the ridge has settled a little in the middle.
def settle(p):
    if p.y < EAVE:
        return p
    return Vector((p.x, p.y - .06 * min(1, (p.y - EAVE) / RISE) * max(0, 1 - (p.x / (HW + GABLE)) ** 2), p.z))


shop = Building(259, settle)
pick = shop.random
front = Wall(shop, (-HW, 0, HD), (1, 0, 0))
east = Wall(shop, (HW, 0, HD), (0, 0, -1))
west = Wall(shop, (-HW, 0, -HD), (0, 0, 1))

door = (1.93, BASE, 2.77, 1.82)
shows = ((.3, .62, 1.5, 1.82), (3.2, .62, 4.4, 1.82))
side = (.75, 1.02, 1.65, 1.82)


def gable(y):
    inset = max(0, HD * (y - EAVE) / RISE)
    return inset, D - inset


front.laps([*(BASE + LAP * k for k in range(14)), EAVE - .05], lambda y: (0, W), WALL, (door, *shows))
for wall in (east, west):
    wall.laps([BASE + LAP * k for k in range(21)], gable, WALL, (side,))
    wall.window(*side, TRIM)
    wall.box((D + .08, .07, .05), D / 2, BASE + .035, .028, TRIM, bevel=.014, spread=.03)
    wall.footing(D, BASE - .03, STONES)
for wall, length in ((front, W), (east, D), (west, D)):
    for x in (.05, length - .05):
        wall.box((.1, EAVE - BASE - .1, .04), x, (EAVE + BASE) / 2 - .05, .03, TRIM, bevel=.012, shade=(.94, .82))
for a, b in ((-.04, door[0] - .08), (door[2] + .08, W + .04)):
    front.box((b - a, .07, .05), (a + b) / 2, BASE + .035, .028, TRIM, bevel=.014, spread=.03)
front.footing(W, BASE - .03, STONES, (door[0] - .16, door[2] + .16))
shop.face([(HW, BASE, -HD), (-HW, BASE, -HD), (-HW, EAVE, -HD), (HW, EAVE, -HD)], [lit(WALL, .6)] * 4)

for x0, y0, x1, y1 in shows:
    front.window(x0, y0, x1, y1, TRIM, bars=((1 / 3, 2 / 3), (.68,)), deep=.06, casing=.08, sill=.1)
    front.box((x1 - x0 - .06, .15, .17), (x0 + x1) / 2, .36, .03, PLANTER, bevel=.014, shade=(.8, 1.05))
    for k in range(5):
        x = x0 + .12 + (x1 - x0 - .24) * k / 4
        shop.blob(front.at(x, .47 + pick.uniform(-.01, .02), .115), (.125, .085 + pick.uniform(0, .02), .085), shop.tone(BOX, .12), sides=7, rings=3)

x0, y0, x1, y1 = door
deep = .08
middle = (x0 + x1) / 2
front.panel(x0, y0, x1, y1, -deep, lit(DOOR, .3))
front.reveal(x0, y0, x1, y1, deep, TRIM, foot=False)
for x in (x0 - .04, x1 + .04):
    front.box((.08, y1 - y0, .045), x, (y0 + y1) / 2, .03, TRIM, bevel=.012, spread=.03)
front.box((x1 - x0 + .26, .11, .06), middle, y1 + .055, .03, TRIM, bevel=.014, spread=.03)
front.box((x1 - x0 + .34, .035, .085), middle, y1 + .125, .03, TRIM, bevel=.01, spread=.03)
front.box((x1 - x0 - .06, y1 - y0 - .03, .03), middle, (y0 + y1) / 2, -deep + .005, DOOR, bevel=.006, shade=(.85, 1.05))
front.box((.56, .5, .014), middle, y0 + .42, -deep + .035, lit(DOOR, 1.14), bevel=.014)
glass = (middle - .25, y0 + .88, middle + .25, y1 - .2)
front.panel(*glass, -deep + .037, DOOR, part="Window")
for x in (glass[0] - .02, middle, glass[2] + .02):
    front.box((.036, glass[3] - glass[1] + .08, .016), x, (glass[1] + glass[3]) / 2, -deep + .035, lit(DOOR, 1.1))
for y in (glass[1] - .02, glass[3] + .02):
    front.box((.5, .036, .016), middle, y, -deep + .035, lit(DOOR, 1.1))
front.box((.035, .13, .01), x1 - .14, y0 + .8, -deep + .035, BRASS)
front.box((.05, .05, .045), x1 - .14, y0 + .8, -deep + .045, BRASS, bevel=.015)
shop.box((1.1, .2, .3), (0, .1, HD + .15), STONES[2], bevel=.03, skip=("-y",), shade=(.82, 1.05))

shop.roof((-HW - GABLE, RIDGE, 0), (1, 0, 0), W + 2 * GABLE, HD + OVERHANG, atan2(RISE, HD), SHINGLES, TRIM, widths=(.27, 3 * W), exposure=.25, fascia=.16)

# A gable over the door breaks the long slope: its wall stands on the front wall, with a vent window that lights.
PEAK, SPAN = .95, .95
vent = (HW - .17, EAVE + .2, HW + .17, EAVE + .5)


def peak(y):
    half = SPAN * max(0, 1 - (y - EAVE) / PEAK)
    return HW - half, HW + half


front.laps([EAVE - .05, EAVE + .2, EAVE + .35, EAVE + .5, EAVE + .7, EAVE + PEAK], peak, WALL, (vent,))
front.window(*vent, TRIM, bars=((.5,), ()), deep=.04, casing=.05, sill=.04)
shop.roof((0, EAVE + PEAK, .2), (0, 0, 1), HD - .08, SPAN + .16, atan2(PEAK, SPAN), SHINGLES, TRIM, widths=(.21, .21), exposure=.19, rakes=(False, True))
front.box((.16, .16, .05), HW, EAVE + PEAK - .14, .11, TRIM, tilt=pi / 4, bevel=.012)

# A brick chimney on the front slope, where the camera sees it stand clear of the roof.
STACK = (1.55, .5)
for course in range(5):
    shop.box((.36, .135, .36), (STACK[0], 3.42 + .135 * course, STACK[1]), BRICKS[course % 2], bevel=.012, skip=("-y",), spread=.09, weather=False)
shop.box((.46, .06, .46), (STACK[0], 4.1, STACK[1]), STONES[1], bevel=.016)
shop.lathe([(.085, 0, CLAY), (.07, .13, CLAY), (.085, .15, lit(CLAY, 1.1)), (.05, .15, lit(CLAY, .3))], (STACK[0], 4.13, STACK[1]))
shop.box((.4, .1, .4), (STACK[0], 3.72, STACK[1] + .02), IRON, skip=("-y", "+y"), spread=0)
shop.box((.34, .75, .34), (STACK[0], 3.76, STACK[1]), WALL, part="Shadow")

# A vent pipe with a coned cap on the other side of the gable, so the slope is broken on both sides of it.
shop.lathe([(.1, 0, lit(IRON, 1.4)), (.05, .05, IRON), (.05, .34, IRON), (.13, .36, IRON), (.015, .47, lit(IRON, 1.3))], (-1.45, 3.62, .5))
shop.box((W - .04, EAVE, D - .04), (0, EAVE / 2, 0), WALL, part="Shadow", skip=("-y",))

LEFT, WIDE, TOP, DROP, REACH = .1, W - .2, 2.24, .24, .53


# The awning cloth: fixed along the wall and along its front bar, sagging between its three stays.
def cloth(s, t):
    sag = .045 * sin(pi * t) * (.55 + .45 * sin(2 * pi * s) ** 2)
    return front.at(LEFT + WIDE * s, TOP - DROP * t - sag, .03 + REACH * t)


for stripe in range(9):
    color = shop.tone(STRIPES[stripe % 2], .03)
    for half in range(2):
        s0, s1 = (stripe + half / 2) / 9, (stripe + (half + 1) / 2) / 9
        for row in range(3):
            t0, t1 = row / 3, (row + 1) / 3
            shades = [lit(color, 1 - .16 * sin(pi * t) + .05 * sin(2 * pi * s) ** 2) for s, t in ((s0, t1), (s1, t1), (s1, t0), (s0, t0))]
            shop.face([cloth(s0, t1), cloth(s1, t1), cloth(s1, t0), cloth(s0, t0)], shades, weather=False)
        hang = (.07, .13) if half == 0 else (.13, .07)
        a, b = cloth(s0, 1), cloth(s1, 1)
        shop.face([a - UP * hang[0], b - UP * hang[1], b, a], [lit(color, .82)] * 2 + [lit(color, .98)] * 2, weather=False)
for s in (.004, .5, .996):
    shop.tube([front.at(LEFT + WIDE * s, TOP - DROP - .38, .02), cloth(s, 1) - UP * .012], [.012, .012], IRON, sides=4)
shop.face([front.at(LEFT, TOP - .05, 0), front.at(LEFT + WIDE, TOP - .05, 0), front.at(LEFT + WIDE, TOP - DROP - .05, REACH), front.at(LEFT, TOP - DROP - .05, REACH)], [WALL] * 4, "Shadow")

front.box((2.3, .5, .05), HW, 2.47, .31, BOARD, bevel=.014, skip=())
front.panel(HW - 1.05, 2.27, HW + 1.05, 2.67, .366, TRIM, part="Sign")
for x in (HW - .9, HW + .9):
    front.box((.03, .12, .012), x, 2.72, .36, IRON)
for x in (HW - 1.45, HW + 1.45):
    front.lantern(x, 2.56, IRON, stand=.3)
shop.anchor("Light", (0, 2.5, HD + .75))
shop.anchor("Door", front.at((door[0] + door[2]) / 2, 0, 0))

for x in (door[0] - .25, door[2] + .25):
    shop.pot(front.at(x, 0, .15), .11, CLAY)
    shop.blob(front.at(x, .34, .15), (.17, .19, .17), BOX, sides=8, rings=4, lumps=.07)

shop.export()
