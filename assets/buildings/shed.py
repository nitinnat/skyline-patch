from math import atan2, cos, hypot, pi, sin

from mathutils import Vector

from kit import Building, Wall, lit, rgb

W, D = 2.5, 2.4
HW, HD = W / 2, D / 2
BASE, EAVE, RISE = .14, 1.95, .9
RIDGE = EAVE + RISE
OVERHANG, GABLE = .28, .22
PITCH = atan2(RISE, HW)

BOARD = rgb(0xb07c4f)
BATTEN = rgb(0x8f6238)
TRIM = rgb(0xe9dcc4)
DOOR = rgb(0x4f7f78)
IRON = rgb(0x34383c)
ASH = rgb(0xc9a36b)
HOSE = rgb(0x4d7a52)
CLAY = rgb(0xc0704a)
STONES = [rgb(c) for c in (0xa39d92, 0x8f8a80, 0xb7b1a5, 0x827d74)]
SHINGLES = [rgb(c) for c in (0x5f6b73, 0x55616a, 0x6c7880, 0x66706f)]


# An old roof: the ridge has settled a little in the middle.
def settle(p):
    if p.y < EAVE - .25:
        return p
    lift = min(1, (p.y - EAVE + .25) / (RISE + .25))
    return Vector((p.x, p.y - .05 * lift * max(0, 1 - (p.z / (HD + GABLE)) ** 2), p.z))


shed = Building(258, settle)
pick = shed.random
front = Wall(shed, (-HW, 0, HD), (1, 0, 0))
east = Wall(shed, (HW, 0, HD), (0, 0, -1))
west = Wall(shed, (-HW, 0, -HD), (0, 0, 1))


def roofline(x):
    return EAVE + RISE * (1 - abs(x - HW) / HW)


def eave(_x):
    return EAVE - .03


def joints(length, count):
    return [0, *(length * k / count + pick.uniform(-.015, .015) for k in range(1, count)), length]


door = (.75, BASE + .02, 1.75, 1.6)
pane = (.2, .98, .56, 1.46)
attic = (1.07, 2.08, 1.43, 2.46)
side = (1.43, .95, 2.03, 1.5)

for wall, length, top, holes, count in ((front, W, roofline, (door, pane, attic), 10), (east, D, eave, (side,), 7), (west, D, eave, (), 7)):
    edges = joints(length, count)
    wall.boards(edges, BASE, top, BOARD, holes, rows=(.5, 1.3))
    wall.battens(edges[1:-1], BASE, top, BATTEN, holes)
    for x in (.045, length - .045):
        wall.box((.09, EAVE - BASE - .08, .03), x, (EAVE + BASE) / 2 - .04, .012, TRIM, bevel=.01, shade=(.92, .8))
    wall.footing(length, BASE, STONES, (door[0] - .12, door[2] + .12) if wall is front else (0, 0))
shed.face([(HW, BASE, -HD), (-HW, BASE, -HD), (-HW, EAVE, -HD), (0, RIDGE, -HD), (HW, EAVE, -HD)], [lit(BOARD, .6)] * 5)

front.window(*pane, TRIM, casing=.055)
front.window(*attic, TRIM, bars=((.5,), ()), casing=.055)
east.window(*side, TRIM)

x0, y0, x1, y1 = door
deep = .06
middle = (x0 + x1) / 2
front.panel(x0, y0, x1, y1, -deep, lit(DOOR, .3))
front.reveal(x0, y0, x1, y1, deep, TRIM, foot=False)
for x in (x0 - .04, x1 + .04):
    front.box((.08, y1 - y0, .04), x, (y0 + y1) / 2, .012, TRIM, bevel=.012, spread=.03)
front.box((x1 - x0 + .24, .1, .055), middle, y1 + .05, .012, TRIM, bevel=.014, spread=.03)
for hinge, lock in ((x0 + .015, middle - .006), (x1 - .015, middle + .006)):
    planks = [hinge + (lock - hinge) * k / 3 for k in range(4)]
    for a, b in zip(planks, planks[1:]):
        front.panel(min(a, b) + .004, y0 + .012, max(a, b) - .004, y1 - .012, -deep + pick.uniform(.012, .02), shed.tone(DOOR, .09), (.8, 1.04))
    wide = abs(lock - hinge)
    centre = (hinge + lock) / 2
    low, high = y0 + .2, y1 - .2
    for y in (low, high):
        front.box((wide - .03, .09, .02), centre, y, -deep + .02, lit(DOOR, .86), bevel=.006)
        front.box((.2, .034, .012), hinge + (.1 if lock > hinge else -.1), y, -deep + .04, IRON)
    brace = atan2(high - low - .09, wide - .05) * (1 if lock > hinge else -1)
    front.box((hypot(high - low - .09, wide - .05) - .04, .08, .018), centre, (low + high) / 2, -deep + .02, lit(DOOR, .86), tilt=brace)
front.box((.17, .04, .014), middle, 1.0, -deep + .04, IRON)
ring = [front.at(middle + .06 + .04 * cos(a), .955 - .04 * sin(a), -deep + .06) for a in (0, pi / 3, 2 * pi / 3, pi)]
shed.tube(ring, [.008] * 4, IRON, sides=4, flat=front.out)
shed.box((1.2, .1, .3), (0, .05, HD + .15), STONES[2], bevel=.026, skip=("-y",), shade=(.85, 1.05))

shed.roof((0, RIDGE, -HD - GABLE), (0, 0, 1), D + 2 * GABLE, HW + OVERHANG, PITCH, SHINGLES, TRIM, widths=(.21, .21), exposure=.2, rakes=(False, True))
shed.box((W - .04, EAVE, D - .04), (0, EAVE / 2, 0), BOARD, part="Shadow", skip=("-y",))

front.box((.17, .17, .05), HW, RIDGE - .15, GABLE - .01, TRIM, tilt=pi / 4, bevel=.012)
front.lantern(2.1, 1.6, IRON)

coil = [front.at(2.1 + (.15 + .008 * sin(5 * a)) * cos(a), 1.02 + (.15 + .008 * sin(5 * a)) * sin(a), .04 + .006 * a)
        for a in (pi / 2 + 2 * pi * k / 14 for k in range(29))]
shed.tube(coil, [.024] * len(coil), HOSE, sides=5, flat=front.out)
front.box((.03, .03, .1), 2.1, 1.19, .012, IRON)

foot, head = front.at(.03, 0, .27), front.at(.1, 1.7, .04)
shed.tube([foot, head], [.026, .022], ASH, sides=5)
front.box((.32, .035, .03), .1, 1.7, .03, IRON)
for k in range(6):
    front.box((.016, .11, .016), .1 + (k - 2.5) * .056, 1.765, .036, IRON, skip=("-z", "-y"))

shed.pot(front.at(.3, 0, .16), .13, CLAY)
shed.pot(front.at(.55, 0, .2), .09, lit(CLAY, .92))

shed.anchor("Light", front.at(2.1, 1.5, .7))
shed.anchor("Door", front.at((door[0] + door[2]) / 2, 0, 0))
shed.export()
