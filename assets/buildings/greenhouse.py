from math import atan2, cos, sin

from mathutils import Matrix, Vector

from glasshouse import FRAME, glasshouse
from kit import Building, Wall, lit, rgb

# The glass greenhouse on its 4 by 3 plot, in the plan of `frontend/src/greenhouse/exterior.ts`: its glass walls stand
# W by D, the door in the south wall at DOOR_X, the benches' tops at BENCH_TOP (the trays the game sets on them stand
# from there), the pendant bulbs the game lights at LAMP_XS and LAMP_Y.
W, D = 3.6, 2.5
HW, HD = W / 2, D / 2
PLINTH, KNEE, EAVE, RIDGE = .14, .45, 1.9, 2.7
WALL = .12
DOOR_X, DOOR, DOOR_TOP = .5, .84, 1.75
BENCH_TOP = .72
LAMP_XS, LAMP_Y = (-.8, .8), 2.25
# A standard seed tray's footprint, as `frontend/src/greenhouse/trays.ts` has it: 6 cells across and 4 deep.
TRAY = (.84, .46, .06)
CELLS = (6, 4)

BRICK = [rgb(c) for c in (0xa86a4f, 0x9c5f46, 0xb27456, 0x965a43, 0xab6c50)]
MORTAR = rgb(0xcfc4b3)
STONES = [rgb(c) for c in (0xa39d92, 0x9c958a, 0xb1ab9f, 0x8f8a80)]
GRAVEL = [rgb(c) for c in (0xb9ab95, 0xa89a84, 0xc6b9a3, 0x9d8f7a)]
FLAG = rgb(0xa8a196)
SLAT = rgb(0xb98d5f)
WOOD = rgb(0xa07a52)
DARK = rgb(0x6e4c30)
IRON = rgb(0x3c3834)
BRASS = rgb(0xb8924f)
SHADE = rgb(0x4f6a5c)
CLAY = rgb(0xc0704a)
PLASTIC = rgb(0x2f3331)
SOIL = rgb(0x4a3426)
GUTTER = rgb(0x59605d)

house = Building(410)
pick = house.random


# Bricks in stretcher bond on one face of a knee wall, from `a` to `b` along it, `out` in front of its middle line.
def bricks(wall, a, b, out):
    courses = 5
    tall = (KNEE - PLINTH) / courses
    for course in range(courses):
        y0 = PLINTH + course * tall
        x = a - (.11 if course % 2 else 0)
        while x < b:
            x0, x1 = max(a, x), min(b, x + .215)
            if x1 - x0 > .03:
                wall.panel(x0 + .005, y0 + .005, x1 - .005, y0 + tall - .005, out, house.tone(pick.choice(BRICK), .05), (.86, 1.04))
            x += .225


# A brick knee wall `length` long from `origin` along `right`, on a stone plinth, bricked on both faces over its mortar.
def knee_wall(origin, right, length):
    outside = Wall(house, origin, right)
    middle = outside.at(length / 2, 0)
    spin = outside.spin
    house.box((length + WALL, KNEE - PLINTH, WALL), middle + Vector((0, (KNEE + PLINTH) / 2, 0)), MORTAR, spin, spread=.02)
    house.box((length + WALL, KNEE, WALL), middle + Vector((0, KNEE / 2, 0)), MORTAR, spin, part="Shadow", skip=("-y",))
    bricks(outside, -WALL / 2, length + WALL / 2, WALL / 2 + .004)
    inside = Wall(house, outside.at(length, 0), -outside.right)
    bricks(inside, -WALL / 2, length + WALL / 2, WALL / 2 + .004)
    x = -.12
    while x < length + .12:
        wide = min(pick.uniform(.38, .56), length + .12 - x)
        high = PLINTH + pick.uniform(-.008, .008)
        house.box((wide - .012, high, WALL + .1), outside.at(x + wide / 2, high / 2), pick.choice(STONES), spin, bevel=.02, spread=.08,
                  shade=(.8, 1.04))
        x += wide


# A slatted bench `long` along `along` and `deep` across, its top at BENCH_TOP: slats on bearers and four legs, braced,
# with a slatted shelf below holding spare pots.
def bench(centre, long, deep, along_x):
    cx, cz = centre

    def at(u, v, y):
        return Vector((cx + u, y, cz + v)) if along_x else Vector((cx + v, y, cz + u))

    def size(u, h, v):
        return (u, h, v) if along_x else (v, h, u)

    slats = 5
    for k in range(slats):
        v = -deep / 2 + (k + .5) * deep / slats
        house.box(size(long, .035, deep / slats - .018), at(0, v, BENCH_TOP + .0075), house.tone(SLAT, .06), bevel=.006)
    for u in (-long / 2 + .06, long / 2 - .06):
        house.box(size(.05, .05, deep - .02), at(u, 0, BENCH_TOP - .035), DARK, bevel=.006)
        for v in (-deep / 2 + .04, deep / 2 - .04):
            house.box((.045, BENCH_TOP - .03, .045), at(u, v, (BENCH_TOP - .03) / 2), DARK, bevel=.008)
    for v in (-deep / 2 + .04, deep / 2 - .04):
        house.box(size(long - .1, .05, .025), at(0, v, BENCH_TOP - .035), DARK, bevel=.006)
    for k in range(3):
        v = -deep / 2 + .06 + k * (deep - .12) / 2
        house.box(size(long - .14, .02, .1), at(0, v, .22), house.tone(WOOD, .06), bevel=.005)
    for k in range(int(long / .45)):
        u = -long / 2 + .25 + k * .45 + pick.uniform(-.05, .05)
        if pick.random() < .65:
            for n in range(pick.choice((1, 2, 3))):
                house.pot(at(u, pick.uniform(-.06, .06), .23 + n * .035), .07, house.tone(CLAY, .06))


# The south wall's door, glazed above a painted panel, with brass hinges and a lever handle.
def door():
    front = Wall(house, (DOOR_X - DOOR / 2, 0, HD), (1, 0, 0))
    x0, x1 = .045, DOOR - .045
    y0, y1 = PLINTH, DOOR_TOP - .035
    stile, mid = .06, KNEE + .1
    for x in (x0 + stile / 2, x1 - stile / 2):
        front.box((stile, y1 - y0, .04), x, (y0 + y1) / 2, -.02, FRAME, bevel=.008, spread=.02)
    for y, tall in ((y0 + .1, .2), (mid, .07), (y1 - .03, .06)):
        front.box((x1 - x0 - 2 * stile, tall, .04), (x0 + x1) / 2, y, -.02, FRAME, bevel=.008, spread=.02)
    front.box((x1 - x0 - 2 * stile, mid - y0 - .2 - .035, .025), (x0 + x1) / 2, (y0 + .2 + mid - .035) / 2, -.0125, lit(FRAME, .94), bevel=.006)
    front.box((.03, y1 - mid - .095, .03), (x0 + x1) / 2, (mid + .035 + y1 - .06) / 2, -.015, FRAME, spread=.02)
    front.panel(x0 + stile, mid + .035, x1 - stile, y1 - .06, 0, FRAME, part="Glass")
    for y in (y0 + .2, y1 - .25):
        front.box((.06, .1, .012), x0 + .015, y, .02, BRASS, spread=.03)
    front.box((.035, .14, .012), x1 - .05, mid + .08, .02, BRASS, spread=.03)
    grip = [front.at(x1 - .05, mid + .12, .03), front.at(x1 - .05, mid + .12, .06), front.at(x1 - .14, mid + .12, .06)]
    house.tube(grip, [.009] * 3, BRASS, sides=6)
    house.box((DOOR + .1, .07, .34), (DOOR_X, .035, HD + .24), STONES[2], bevel=.02, skip=("-y",), shade=(.85, 1.05))


# Gravel spread over the floor inside the knee wall, in patches of slightly different stones, and a path of stone flags
# from the door to the back bench.
def floor():
    columns, rows = 12, 8
    x0, z0 = -HW + .07, -HD + .07
    du, dv = (W - .14) / columns, (D - .14) / rows
    for i in range(columns):
        for j in range(rows):
            corners = [(x0 + i * du, z0 + j * dv), (x0 + (i + 1) * du, z0 + j * dv), (x0 + (i + 1) * du, z0 + (j + 1) * dv), (x0 + i * du, z0 + (j + 1) * dv)]
            house.face([Vector((x, PLINTH + .005, z)) for x, z in reversed(corners)], [house.tone(pick.choice(GRAVEL), .05)] * 4)
    z = HD - .2
    while z > -HD + .6:
        long = pick.uniform(.28, .36)
        house.box((pick.uniform(.5, .6), .025, long - .03), (DOOR_X + pick.uniform(-.02, .02), PLINTH + .015, z - long / 2), house.tone(FLAG, .08),
                  bevel=.01, skip=("-y",))
        z -= long


# A cord down from the ridge to each pendant bulb, under a green enamel shade.
def pendants():
    for x in LAMP_XS:
        house.tube([(x, RIDGE - .02, 0), (x, LAMP_Y + .14, 0)], [.006, .006], IRON, sides=4, flat=Vector((0, 0, 1)))
        house.lathe([(.02, LAMP_Y + .16, SHADE), (.03, LAMP_Y + .14, SHADE), (.1, LAMP_Y + .06, lit(SHADE, 1.1)), (.115, LAMP_Y + .04, lit(SHADE, 1.2)),
                     (.1, LAMP_Y + .05, lit(SHADE, .5))], (x, 0, 0), sides=10, weather=False)


# The downpipe from the south gutter's east end, clipped to the corner post and turning out at its foot.
def downpipe():
    x, z = HW + .06, HD + .11
    house.tube([(x, EAVE - .03, z), (x, EAVE - .12, z), (x, .14, z), (x + .03, .07, z), (x + .09, .05, z)], [.026] * 5, GUTTER, sides=8,
               flat=Vector((0, 0, 1)))
    for y in (1.4, .7):
        house.box((.07, .03, .07), (x, y, z), lit(GUTTER, .8))
    house.box((.14, .03, .16), (x + .09, .015, z), STONES[3], bevel=.01)


# A roof light on the south slope, its sash hinged at the ridge and propped open on a stay.
def roof_vent():
    pitch = atan2(RIDGE - EAVE, HD)
    lift = .22
    hinge = Vector((-.9, RIDGE - .05, .04))
    down = Vector((0, -sin(pitch + lift), cos(pitch + lift)))
    across = Vector((1, 0, 0))
    long, wide = .62, .6
    out = across.cross(down) * -1
    frame = Matrix((across, out, down)).transposed()
    for k in (-1, 1):
        house.box((.035, .035, long), hinge + across * k * wide / 2 + down * long / 2 + out * .02, FRAME, frame, bevel=.006)
    house.box((wide, .035, .035), hinge + down * long + out * .02, FRAME, frame, bevel=.006)
    corners = [hinge - across * wide / 2, hinge + across * wide / 2, hinge + across * wide / 2 + down * long, hinge - across * wide / 2 + down * long]
    house.face([c + out * .02 for c in corners], [FRAME] * 4, part="Glass", weather=False)
    house.tube([hinge + down * long + out * .01, Vector((-.9, RIDGE - (RIDGE - EAVE) * .55 + .02, HD * .55))], [.006] * 2, IRON,
               sides=4, flat=Vector((1, 0, 0)))


# A standard seed tray of black plastic, its 24 cells of dark compost behind thin walls under a rolled rim. The game
# copies it onto every bench slot that holds a tray, and draws what is sown in it.
def tray():
    across, deep, tall = TRAY
    columns, rows = CELLS
    house.box((across + .02, tall - .008, deep + .02), (0, (tall - .008) / 2, 0), PLASTIC, bevel=.006, skip=("+y",), part="Tray", spread=0)
    for side in (-1, 1):
        house.box((across + .03, .012, .02), (0, tall - .004, side * (deep / 2 + .005)), lit(PLASTIC, 1.15), bevel=.004, part="Tray", spread=0)
        house.box((.02, .012, deep + .03), (side * (across / 2 + .005), tall - .004, 0), lit(PLASTIC, 1.15), bevel=.004, part="Tray", spread=0)
    cell = (across / columns, deep / rows)
    for c in range(columns):
        for r in range(rows):
            x, z = -across / 2 + (c + .5) * cell[0], -deep / 2 + (r + .5) * cell[1]
            house.box((cell[0] - .01, .004, cell[1] - .01), (x, tall - .008, z), lit(SOIL, 1 + pick.uniform(-.1, .1)), skip=("-y",), part="Tray", spread=0)
    for c in range(1, columns):
        house.box((.008, .014, deep), (-across / 2 + c * cell[0], tall - .005, 0), PLASTIC, skip=("-y",), part="Tray", spread=0)
    for r in range(1, rows):
        house.box((across, .014, .008), (0, tall - .005, -deep / 2 + r * cell[1]), PLASTIC, skip=("-y",), part="Tray", spread=0)


for origin, right, length in (((-HW, 0, HD), (1, 0, 0), DOOR_X - DOOR / 2 + HW), ((DOOR_X + DOOR / 2, 0, HD), (1, 0, 0), HW - DOOR_X - DOOR / 2),
                              ((HW, 0, -HD), (-1, 0, 0), W), ((HW, 0, HD), (0, 0, -1), D), ((-HW, 0, -HD), (0, 0, 1), D)):
    knee_wall(origin, right, length)
glasshouse(house, (0, 0, 0), W, D, KNEE, EAVE, RIDGE, WALL, DOOR_X, DOOR, DOOR_TOP, PLINTH, hull=True)
door()
floor()
bench((0, -HD + .3), W - .2, .5, True)
for side in (-1, 1):
    bench((side * (HW - .3), .125), 1.65, .5, False)
pendants()
downpipe()
roof_vent()
tray()
house.export()
