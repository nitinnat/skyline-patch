from math import cos, pi, sin, tan, tau

from mathutils import Vector

from kit import UP, Room, lit, rgb, spun

# The cottage's fittings, in the plan of `frontend/src/interior/cottage.ts`: a living room 8 wide and a kitchen 6 wide
# east of it, both 6 deep, their north walls at z = 0 and the floor boards' top at y = .05. The hearth (or the stove
# before the chimney) stands at x = 3.5, the window seat under the north window at x = 6.1, the bookshelf over the
# stairs corner and the kitchen run along the kitchen's north wall from x = 8.1 to 13.9.
FLOOR = .05
HEARTH_X = 3.5

OAK = rgb(0xa87b52)
DARK = rgb(0x5c4130)
TRIM = rgb(0x7d5c40)
CREAM = rgb(0xf3ece0)
PAINT = rgb(0xece2cf)
SAGE = rgb(0x7b9478)
SAGE_DARK = rgb(0x617a5f)
BRASS = rgb(0xc9a15a)
COPPER = rgb(0xb8734a)
IRON = rgb(0x34302e)
ENAMEL = rgb(0xe9dfc8)
STONES = [rgb(c) for c in (0xb3a898, 0x9f9587, 0xc2b8a8, 0x8f877b, 0xaba08f, 0xa39d92)]
MORTAR = rgb(0x7d7468)
BRICK = [rgb(c) for c in (0x7a3f2c, 0x6c3727, 0x834634, 0x5e3024)]
SLATE = [rgb(c) for c in (0x5f6366, 0x55595c, 0x686b6c)]
BARK = rgb(0x5a3f2a)
GRAIN = rgb(0xd8b98a)
CLAY = [rgb(c) for c in (0xb4603f, 0xa8573a, 0xbd6c49, 0x9f5236)]
BOOKS = [rgb(c) for c in (0x8c5a46, 0x5f7468, 0xc2a36b, 0x6d6f8a, 0xa8806b, 0x4f5f58, 0xd8c7a0)]
TILES = [rgb(c) for c in (0xefe8da, 0xf4eee2, 0xe8e0cf)]
LEAF = rgb(0x5d8a4a)

# The fire over the logs in three flickering clumps, left, middle and right, each a tall tongue and the licks round it:
# (dx from the hearth's middle, foot height, z, height, lean of the tip in x and z, width).
FIRE = (
    ((-.2, .29, .31, .4, (-.06, .02), .08), (-.31, .27, .37, .2, (-.04, .02), .05), (-.1, .31, .27, .26, (.03, -.01), .055)),
    ((.03, .33, .3, .56, (.04, -.01), .1), (-.05, .35, .35, .3, (-.03, .02), .06), (.13, .33, .27, .36, (.04, .01), .06),
     (.0, .3, .38, .18, (0, .03), .055)),
    ((.25, .29, .31, .42, (.07, 0), .078), (.35, .26, .36, .21, (.04, .02), .05), (.17, .32, .36, .27, (-.02, .02), .055)),
)

room = Room(338)
pick = room.random


# Fieldstone over the face z = `z` from x0 to x1 and y0 to y1, leaving out the `holes` (x0, y0, x1, y1), over a dark
# mortar bed: courses of uneven height, each stone its own width, tone and depth, its corners knocked off unevenly and a
# little out of level, and now and then a long stone standing up through two courses.
def stonework(x0, x1, y0, y1, z, holes=(), course=.22):
    mortar = room.tone(MORTAR, .02)
    xs = sorted({x0, x1, *(c for h in holes for c in (h[0], h[2]) if x0 < c < x1)})
    for a, b in zip(xs, xs[1:]):
        ys = sorted({y0, y1, *(c for h in holes if h[0] < b and a < h[2] for c in (h[1], h[3]) if y0 < c < y1)})
        for c, d in zip(ys, ys[1:]):
            if not any(h[0] <= a and b <= h[2] and h[1] <= c and d <= h[3] for h in holes):
                room.face([Vector((a, c, z)), Vector((b, c, z)), Vector((b, d, z)), Vector((a, d, z))], [mortar] * 4)
    y, standing = y0, []
    while y < y1 - .03:
        tall = min(course * pick.uniform(.7, 1.3), y1 - y)
        x, rising = x0 - pick.uniform(0, .16), []
        while x < x1 - .03:
            wide = pick.uniform(.16, .46)
            a, b = max(x, x0), min(x + wide, x1)
            x += wide
            if b - a < .06 or any(c < (a + b) / 2 < d for c, d in standing):
                continue
            through = [h for h in holes if h[0] < b and a < h[2]]
            high = tall + (course * .85 if not through and y + tall + course < y1 and pick.random() < .16 else 0)
            cy = y + high / 2
            if any(h[0] < (a + b) / 2 < h[2] and h[1] < cy < h[3] for h in holes):
                continue
            for h in holes:
                if h[1] < cy < h[3]:
                    if a < h[0] < b:
                        b = h[0]
                    if a < h[2] < b:
                        a = h[2]
            if b - a < .06:
                continue
            if high > tall:
                rising.append((a, b))
            w, h = (b - a - .026) / 2, (high - .026) / 2
            knock = [pick.uniform(.008, min(w, h) * .45) for _ in range(8)]
            outline = [(-w + knock[0], -h), (w - knock[1], -h), (w, -h + knock[2]), (w, h - knock[3]), (w - knock[4], h), (-w + knock[5], h),
                       (-w, h - knock[6]), (-w, -h + knock[7])]
            outline = [(u + pick.uniform(-.008, .008), v + pick.uniform(-.008, .008)) for u, v in outline]
            proud = pick.uniform(.03, .06)
            room.slab(outline, proud, ((a + b) / 2, cy + pick.uniform(-.01, .01), z + proud / 2), pick.choice(STONES),
                      spun(pick.uniform(-.06, .06), "Z"), shade=(.86, 1.08), spread=.09)
        standing = rising
        y += tall


# A shade on an arm off the wall at x, y: a brass back plate and cup, and a flared shade the game lights at dusk.
def sconce(x, y):
    room.box((.1, .19, .022), (x, y - .04, .011), BRASS, bevel=.007, part="Gloss")
    room.tube([(x, y - .07, .02), (x, y - .07, .09), (x, y - .03, .17), (x, y + .01, .2)], [.011] * 4, BRASS, sides=6, part="Gloss",
              flat=Vector((1, 0, 0)))
    room.lathe([(.012, -.012, BRASS), (.04, .01, BRASS), (.036, .022, lit(BRASS, 1.15))], (x, y, .24), sides=10, part="Gloss")
    room.band([(.14, 0, CREAM), (.128, .06, CREAM), (.1, .15, CREAM), (.08, .2, CREAM)], (x, y + .005, .24), sides=16, part="Lamp")
    room.band([(.142, -.004, BRASS), (.142, .012, BRASS)], (x, y + .005, .24), sides=16, part="Gloss")


# Before the chimney: a small iron stove on a slate pad, a heat shield of glazed terracotta tiles behind it, its flue up
# through the ceiling, its door glass glowing when the fire is in.
def stove(x):
    for row in range(7):
        for col in range(6):
            room.box((.19, .19, .02), (x - .5 + col * .2, .2 + row * .2, .012), CLAY[(row * 5 + col * 3) % 4], bevel=.008,
                     skip=("-z",), spread=.06, part="Gloss")
    room.box((1.28, .04, .05), (x, 1.53, .025), TRIM, bevel=.01)
    for side in (-1, 1):
        room.box((.04, 1.44, .05), (x + side * .62, .81, .025), TRIM, bevel=.01)
    for col in range(2):
        for row in range(2):
            room.box((.69, .05, .49), (x - .35 + col * .7, FLOOR + .01, .3 + row * .5), SLATE[(col + row) % 3], bevel=.015,
                     skip=("-y",), spread=.05)
    body = (x, .5, .5)
    for dx in (-.28, .28):
        for dz in (.28, .72):
            room.lathe([(.035, FLOOR, IRON), (.028, .1, IRON), (.04, .16, lit(IRON, 1.2))], (x + dx, 0, dz), sides=6, part="Gloss")
    room.box((.7, .66, .58), body, IRON, bevel=.04, shade=(.85, 1.05), part="Gloss")
    for dx in (-.36, .36):
        for k in range(5):
            room.box((.012, .5, .04), (x + dx, .5, .3 + k * .1), lit(IRON, 1.25), bevel=.004, part="Gloss")
    room.box((.8, .06, .68), (x, .86, .5), lit(IRON, 1.1), bevel=.02, part="Gloss")
    room.box((.5, .36, .03), (x, .53, .8), lit(IRON, 1.2), bevel=.01, part="Gloss")
    room.box((.36, .22, .01), (x, .53, .815), IRON, part="Ember")
    room.box((.022, .2, .012), (x, .53, .822), lit(IRON, 1.3), part="Gloss")
    room.rod((x + .19, .62, .83), (x + .19, .62, .88), .012, BRASS, part="Gloss")
    room.rod((x + .14, .62, .88), (x + .24, .62, .88), .014, BRASS, part="Gloss")
    for k in range(4):
        room.box((.06, .02, .01), (x - .15 + k * .1, .26, .8), lit(IRON, .6), part="Gloss")
    room.lathe([(.12, .89, IRON), (.12, .93, lit(IRON, 1.2)), (.095, .95, IRON)], (x, 0, .5), sides=14, part="Gloss")
    room.band([(.09, .95, IRON), (.09, 1.6, lit(IRON, 1.15)), (.1, 1.62, lit(IRON, 1.3)), (.1, 1.66, lit(IRON, 1.3)),
               (.09, 1.68, IRON), (.09, 3.02, lit(IRON, 1.1))], (x, 0, .5), sides=14, part="Gloss")
    kettle(x + .14, .89, .42)


def kettle(x, y, z):
    room.lathe([(.1, y, COPPER), (.12, y + .05, COPPER), (.11, y + .12, lit(COPPER, 1.15)), (.06, y + .17, COPPER),
                (.03, y + .2, lit(COPPER, .8)), (.025, y + .22, BRASS)], (x, 0, z), sides=12, part="Gloss")
    room.tube([(x + .08, y + .06, z), (x + .17, y + .12, z), (x + .2, y + .18, z)], [.025, .016, .012], COPPER, sides=6, part="Gloss",
              flat=Vector((0, 0, 1)))
    room.tube([(x - .07, y + .14, z), (x - .05, y + .26, z), (x + .05, y + .26, z), (x + .07, y + .14, z)], [.01] * 4, IRON,
              sides=5, part="Gloss", flat=Vector((0, 0, 1)))


# Once the chimney is up: a fieldstone fireplace and chimney breast, a sooty brick firebox with splayed cheeks, iron
# fire dogs with logs across them over a bed of embers, the fire's `Flame` clumps over them, an oak mantel beam on stone
# corbels, a flagstone hearth, and candles, a picture and a vase on the mantel.
def hearth(x):
    left, right = x - 1.1, x + 1.1
    opening = (x - .55, FLOOR, x + .55, .95)
    for a, b in ((left, x - .55), (x + .55, right)):
        room.box((b - a, 1.23, .46), ((a + b) / 2, FLOOR + .615, .23), MORTAR, spread=.02)
    room.box((1.1, .3, .46), (x, 1.13, .23), MORTAR, spread=.02)
    stonework(left, right, FLOOR + .02, 1.26, .46, (opening,))
    for side, edge in ((-1, left), (1, right)):
        y = FLOOR + .02
        while y < 1.24:
            tall = pick.uniform(.18, .25)
            room.box((.05, tall - .02, pick.uniform(.2, .44)), (edge + side * .015, y + tall / 2, .26), pick.choice(STONES),
                     bevel=.018, spread=.08)
            y += tall
    room.box((1.34, .2, .1), (x, 1.03, .5), STONES[2], bevel=.025, spread=.03, shade=(.86, 1.05))
    room.box((.2, .24, .12), (x, 1.03, .51), lit(STONES[2], 1.05), bevel=.03, spread=.02)
    back, deep = .1, .38
    for row in range(10):
        y = FLOOR + .02 + row * .088
        soot = .95 - .55 * row / 9
        for k in range(5):
            u = x - .5 + k * .22 + (.11 if row % 2 else 0)
            a, b = max(u - .105, x - .5), min(u + .105, x + .5)
            if b - a > .04:
                room.box((b - a - .01, .078, .03), ((a + b) / 2, y + .044, back), lit(pick.choice(BRICK), soot), bevel=.006, skip=("-z",))
        for side in (-1, 1):
            for k in range(2):
                spot = Vector((x + side * (.5 + .025 * (k + .5)), y + .044, back + (k + .5) * deep / 2))
                room.box((.03, .078, deep / 2 - .012), spot, lit(pick.choice(BRICK), soot * .85), spun(side * -.12),
                         bevel=.006)
    for k in range(4):
        room.box((.255, .03, .36), (x - .39 + k * .26, FLOOR + .01, .3), lit(pick.choice(BRICK), .7), bevel=.008, skip=("-y",))
    room.box((1.04, .04, .3), (x, .97, .26), lit(MORTAR, .4), skip=("-y",))
    room.blob((x + .04, FLOOR + .05, .3), (.34, .05, .13), rgb(0x3a1a0c), sides=10, rings=2, lumps=.25, part="Ember")
    for dx in (-.3, .3):
        room.tube([(x + dx, FLOOR, .46), (x + dx, .2, .46), (x + dx, .2, .2), (x + dx, FLOOR, .16)], [.016] * 4, IRON, sides=5,
                  flat=Vector((1, 0, 0)))
        room.lathe([(.012, .2, IRON), (.035, .26, IRON), (.04, .31, lit(IRON, 1.3)), (.02, .35, IRON)], (x + dx, 0, .47), sides=8,
                   part="Gloss")
    room.log((x - .42, .22, .34), (x + .4, .25, .38), .055, BARK, GRAIN)
    room.log((x - .36, .23, .23), (x + .44, .21, .25), .05, lit(BARK, 1.1), GRAIN)
    room.log((x - .2, .33, .3), (x + .28, .32, .3), .045, lit(BARK, .9), GRAIN)
    for k, tongues in enumerate(FIRE):
        for dx, y, z, height, lean, width in tongues:
            room.flame((x + dx, y, z), height, lean, width, part=f"Flame{k}")
    for k, (a, b) in enumerate(((-1.2, -.05), (-.05, .55), (.55, 1.2))):
        room.box((b - a - .015, .06, .58), (x + (a + b) / 2, FLOOR + .015, .79), STONES[(k * 2 + 1) % 6], bevel=.018, skip=("-y",),
                 spread=.05)
    for side in (-1, 1):
        room.slab([(0, 0), (.17, 0), (.16, -.04), (.08, -.1), (0, -.13)], .16, (x + side * .95, 1.255, .5), STONES[0], spun(-pi / 2),
                  bevel=.012)
    room.box((2.5, .17, .4), (x, 1.34, .44), DARK, bevel=.022, shade=(.8, 1.06), spread=.05)
    room.box((2.46, .015, .36), (x, 1.43, .44), lit(DARK, 1.18), spread=0)
    room.box((1.7, 1.6, .38), (x, 2.22, .19), MORTAR, spread=.02)
    stonework(x - .85, x + .85, 1.42, 3.0, .38, course=.2)
    for side in (-1, 1):
        y = 1.42
        while y < 2.98:
            tall = pick.uniform(.18, .24)
            room.box((.05, min(tall, 3.0 - y) - .02, pick.uniform(.18, .36)), (x + side * .875, y + min(tall, 3.0 - y) / 2, .2),
                     pick.choice(STONES), bevel=.016, spread=.08)
            y += tall
    for dx in (-.95, .95):
        candle(x + dx, 1.43)
    lean = spun(-.12, "X")
    at = Vector((x + .38, 1.66, .47))
    room.box((.52, .44, .035), at, DARK, lean, bevel=.01)
    room.box((.42, .34, .01), at + lean.to_3x3() @ Vector((0, 0, .02)), rgb(0xa9c0cc), lean)
    room.box((.42, .14, .012), at + lean.to_3x3() @ Vector((0, -.1, .022)), rgb(0x6f8a5c), lean)
    room.box((.24, .08, .013), at + lean.to_3x3() @ Vector((-.09, -.02, .023)), rgb(0x86a06a), lean, bevel=.004)
    room.lathe([(.04, 1.43, rgb(0x7f9a8c)), (.08, 1.5, rgb(0x7f9a8c)), (.07, 1.6, lit(rgb(0x7f9a8c), 1.1)), (.035, 1.66, rgb(0x7f9a8c)),
                (.045, 1.7, lit(rgb(0x7f9a8c), 1.2))], (x - .42, 0, .48), sides=12, part="Gloss")
    for k in range(5):
        a = tau * k / 5
        tip = Vector((x - .42 + .14 * cos(a), 1.92 + .05 * sin(3 * a), .48 + .08 * sin(a)))
        room.tube([Vector((x - .42, 1.66, .48)), tip], [.007, .005], rgb(0x6f7d4a), sides=3)
        room.blob(tip, (.03, .025, .03), rgb(0xe8d9a8) if k % 2 else rgb(0xd9a07a), sides=5, rings=2, lumps=.15)
    tools(x + 1.3, .86)


def candle(x, y):
    room.lathe([(.06, y, BRASS), (.06, y + .015, lit(BRASS, 1.2)), (.018, y + .03, BRASS), (.015, y + .11, BRASS), (.035, y + .125, BRASS),
                (.03, y + .135, lit(BRASS, 1.2))], (x, 0, .5), sides=10, part="Gloss")
    room.lathe([(.022, y + .135, CREAM), (.022, y + .32, CREAM), (.012, y + .33, CREAM)], (x, 0, .5), sides=8)
    room.lathe([(.012, y + .335, CREAM), (.016, y + .36, CREAM), (.001, y + .4, CREAM)], (x, 0, .5), sides=6, part="Lamp")


# A stand of fire irons on the hearth's corner: a round foot, an upright with a hook bar, a poker and a brush.
def tools(x, z):
    room.lathe([(.09, FLOOR, IRON), (.08, FLOOR + .03, lit(IRON, 1.2)), (.015, FLOOR + .05, IRON)], (x, 0, z), sides=10, part="Gloss")
    room.rod((x, FLOOR + .04, z), (x, .78, z), .012, IRON, part="Gloss")
    room.rod((x - .08, .72, z), (x + .08, .72, z), .01, IRON, part="Gloss")
    room.lathe([(.016, .78, BRASS), (.024, .8, BRASS), (.001, .84, BRASS)], (x, 0, z), sides=8, part="Gloss")
    room.rod((x - .07, .74, z + .02), (x - .06, FLOOR + .12, z + .04), .009, IRON, part="Gloss")
    room.rod((x + .07, .74, z + .02), (x + .06, .2, z + .04), .009, IRON, part="Gloss")
    room.lathe([(.035, FLOOR + .06, rgb(0x3a2e24)), (.04, .14, rgb(0x5a4632)), (.02, .21, BRASS)], (x + .06, 0, z + .04), sides=8)


# A wicker basket of split logs by the hearth.
def basket(x, z):
    room.lathe([(.1, FLOOR, rgb(0x8a6a42)), (.125, .19, rgb(0xa88654)), (.13, .28, rgb(0xb8966a))], (x, 0, z), sides=12, smooth=False)
    room.band([(.13, .28, rgb(0x8a6a42)), (.135, .31, rgb(0x9c7a4c))], (x, 0, z), sides=12, cap=False)
    for k in range(6):
        a = tau * k / 6 + pick.uniform(-.2, .2)
        base = Vector((x + .05 * cos(a), .1, z + .05 * sin(a)))
        lean = Vector((.03 * cos(a), .4, .03 * sin(a)))
        room.log(base, base + lean, .03 + pick.uniform(0, .008), lit(BARK, pick.uniform(.9, 1.15)), GRAIN)


# Base cabinets under an oak block worktop along the kitchen's north wall, a fireclay sink under the window with a
# swan-neck tap, an enamel range at the east end, metro tiles behind, open shelves of crockery and jars, and a rail of
# copper pans over the range.
def kitchen():
    x0, x1, range_x = 8.1, 13.9, 13.3
    run = range_x - .52
    room.box((run - x0, .1, .52), ((x0 + run) / 2, FLOOR + .05, .27), lit(SAGE_DARK, .5), skip=("-y",))
    room.box((run - x0, .76, .58), ((x0 + run) / 2, .53, .3), SAGE, bevel=.012, shade=(.9, 1.04))
    for a, b in ((x0, 10.35), (11.25, run)):
        count = round((b - a) / .56)
        wide = (b - a) / count
        for k in range(count):
            cx = a + wide * (k + .5)
            room.front(cx - wide / 2 + .008, .17, cx + wide / 2 - .008, .72, .59, SAGE)
            room.knob(cx + (wide / 2 - .07) * (1 if k % 2 else -1), .62, .63, BRASS)
            room.front(cx - wide / 2 + .008, .74, cx + wide / 2 - .008, .875, .59, SAGE, rail=.035)
            room.tube([(cx - .06, .81, .62), (cx - .05, .79, .64), (cx + .05, .79, .64), (cx + .06, .81, .62)], [.008] * 4, BRASS,
                      sides=5, part="Gloss", flat=Vector((0, 0, 1)))
    for a, b in ((x0, 10.35), (11.25, run)):
        for k in range(5):
            room.box((b - a, .055, .134), ((a + b) / 2, .935, .02 + .068 + k * .136), lit(OAK, 1 + .05 * ((k * 3) % 5 - 2)), bevel=.008,
                     spread=.04)
    sink(10.8)
    room.box((1.0, .86, .62), (range_x, .5, .33), ENAMEL, bevel=.03, shade=(.9, 1.04), part="Gloss")
    room.box((1.0, .05, .14), (range_x, .045, .58), IRON, skip=("-y",))
    room.box((.98, .035, .6), (range_x, .945, .32), IRON, bevel=.01, part="Gloss")
    for dx, dz in ((-.24, .2), (.24, .2), (-.24, .46), (.24, .46)):
        room.lathe([(.11, .962, lit(IRON, 1.3)), (.1, .97, IRON), (.05, .97, lit(IRON, .7)), (.04, .975, lit(IRON, 1.5))],
                   (range_x + dx, 0, dz), sides=12, part="Gloss")
        for a in (0, pi / 2):
            room.box((.2 * abs(cos(a)) + .01, .012, .2 * abs(sin(a)) + .01), (range_x + dx, .978, dz), IRON, part="Gloss")
    room.box((1.0, .12, .06), (range_x, 1.02, .04), ENAMEL, bevel=.015, part="Gloss")
    room.box((.84, .5, .025), (range_x, .5, .645), lit(ENAMEL, 1.03), bevel=.012, part="Gloss")
    room.box((.5, .24, .012), (range_x, .5, .662), rgb(0x2e2a28), bevel=.004, part="Gloss")
    room.rod((range_x - .38, .8, .69), (range_x + .38, .8, .69), .013, rgb(0xd8d2c4), part="Gloss")
    for dx in (-.36, .36):
        room.rod((dx + range_x, .8, .65), (dx + range_x, .8, .69), .01, rgb(0xd8d2c4), part="Gloss")
    for k in range(4):
        room.knob(range_x - .3 + .2 * k, .87, .63, rgb(0x2e2a28), .026)
    room.box((.84, .1, .025), (range_x, .17, .645), lit(ENAMEL, .97), bevel=.01, part="Gloss")
    room.rod((range_x - .15, .17, .668), (range_x + .15, .17, .668), .008, rgb(0xd8d2c4), part="Gloss")
    for row in range(4):
        for k in range(22):
            u = x0 + .15 + k * .3 - (.15 if row % 2 else 0)
            a, b = max(u - .14, x0), min(u + .14, x1)
            if b - a < .05 or (9.95 < (a + b) / 2 < 11.65 and row > 0):
                continue
            room.box((b - a - .012, .13, .02), ((a + b) / 2, 1.04 + row * .15, .012), pick.choice(TILES), bevel=.008, skip=("-z",),
                     part="Gloss", spread=.03)
    shelves(8.8)
    pans(13.1)
    worktop()


def sink(x):
    white = rgb(0xf2efe8)
    room.box((.9, .24, .06), (x, .84, .6), white, bevel=.02, part="Gloss")
    room.box((.9, .24, .06), (x, .84, .06), white, bevel=.02, part="Gloss")
    for side in (-1, 1):
        room.box((.06, .24, .5), (x + side * .42, .84, .33), white, bevel=.02, part="Gloss")
    room.box((.8, .03, .5), (x, .74, .33), lit(white, .82), part="Gloss")
    room.disc((x, .757, .35), UP, .03, rgb(0x6b6f72), sides=8, part="Gloss")
    room.rod((x - .45, .71, .6), (x + .45, .71, .6), .01, BRASS, part="Gloss")
    for k in range(7):
        room.box((.13, .52, .03), (x - .39 + k * .13, .445, .59 + .015 * (k % 2)), lit(rgb(0xcbd5c0), 1 + .05 * (k % 2)), bevel=.012)
    chrome = rgb(0xd8d2c4)
    room.tube([(x, .97, .09), (x, 1.3, .09), (x, 1.36, .14), (x, 1.32, .23), (x, 1.2, .26)], [.018, .016, .016, .016, .015], chrome,
              sides=7, part="Gloss", flat=Vector((1, 0, 0)))
    for side in (-1, 1):
        room.rod((x + side * .13, .97, .09), (x + side * .13, 1.06, .09), .02, chrome, part="Gloss")
        room.rod((x + side * .13 - .04, 1.07, .09), (x + side * .13 + .04, 1.07, .09), .008, chrome, part="Gloss")
        room.rod((x + side * .13, 1.07, .05), (x + side * .13, 1.07, .13), .008, chrome, part="Gloss")


def worktop():
    room.box((.36, .025, .26), (9.4, .975, .4), rgb(0xc69a69), bevel=.01, shade=(.8, 1.05))
    room.lathe([(.07, .965, rgb(0xd8c7a0)), (.09, 1.06, rgb(0xe0d2b2)), (.085, 1.16, rgb(0xd8c7a0)), (.06, 1.17, rgb(0x9c7a4c)),
                (.02, 1.2, rgb(0x9c7a4c))], (8.55, 0, .3), sides=12, part="Gloss")
    room.lathe([(.06, .965, rgb(0x8fa38a)), (.065, 1.12, rgb(0x8fa38a)), (.055, 1.13, lit(rgb(0x8fa38a), 1.2))], (12.35, 0, .2),
               sides=10, part="Gloss")
    for k in range(4):
        a = tau * k / 4 + .4
        room.rod((12.35, 1.0, .2), (12.35 + .06 * cos(a), 1.3, .2 + .06 * sin(a)), .008, rgb(0xc69a69))
    room.lathe([(.06, .965, CREAM), (.14, 1.01, CREAM), (.15, 1.04, lit(CREAM, 1.05))], (11.85, 0, .42), sides=14, part="Gloss")
    for k, color in enumerate((rgb(0xd65a3a), rgb(0xe0b040), rgb(0x9fbf5a), rgb(0xd65a3a))):
        a = tau * k / 4
        room.blob((11.85 + .06 * cos(a), 1.05 + .02 * (k % 2), .42 + .05 * sin(a)), (.045, .04, .045), color, sides=6, rings=3, lumps=.05)


def shelves(x):
    for y in (1.75, 2.3):
        room.box((1.2, .045, .26), (x, y, .13), OAK, bevel=.01, spread=.05)
        for dx in (-.48, .48):
            room.slab([(0, 0), (.22, 0), (.2, -.03), (.04, -.18), (0, -.2)], .025, (x + dx, y - .022, 0), IRON, spun(-pi / 2), bevel=.004)
    for k in range(4):
        room.tube([(x - .4 + k * .2, 1.89, .025), (x - .4 + k * .2, 1.89, .05)], [.1, .1], [CREAM, rgb(0x9fb3c0), rgb(0xd9a07a), CREAM][k],
                  sides=14, part="Gloss", flat=UP)
        room.tube([(x - .4 + k * .2, 1.89, .05), (x - .4 + k * .2, 1.89, .052)], [.07, .07], lit([CREAM, rgb(0x9fb3c0), rgb(0xd9a07a), CREAM][k], .9),
                  sides=14, part="Gloss", flat=UP)
    for k, (fill, tall) in enumerate(((rgb(0xc9a77a), .18), (rgb(0x8fa38a), .14), (rgb(0xe0d2b2), .2), (rgb(0xa8573a), .12))):
        jx = x - .42 + k * .27
        room.lathe([(.055, 2.325, rgb(0xcfd8d2)), (.06, 2.33, rgb(0xcfd8d2)), (.06, 2.33 + tall * .7, fill), (.06, 2.33 + tall, rgb(0xcfd8d2)),
                    (.045, 2.34 + tall, rgb(0xcfd8d2))], (jx, 0, .13), sides=10, part="Gloss")
        room.lathe([(.05, 2.34 + tall, rgb(0x8c6b3c)), (.05, 2.37 + tall, rgb(0x8c6b3c)), (.02, 2.38 + tall, lit(rgb(0x8c6b3c), 1.2))],
                   (jx, 0, .13), sides=10)
    for k in range(3):
        room.lathe([(.05, 1.775 + k * .035, CREAM), (.09, 1.805 + k * .035, CREAM), (.085, 1.81 + k * .035, lit(CREAM, 1.05))], (x + .3, 0, .14),
                   sides=12, part="Gloss")


def pans(x):
    room.rod((x - .62, 2.15, .2), (x + .62, 2.15, .2), .014, BRASS, part="Gloss")
    for side in (-1, 1):
        room.rod((x + side * .6, 2.15, .02), (x + side * .6, 2.15, .2), .012, BRASS, part="Gloss")
        room.disc((x + side * .6, 2.15, .006), Vector((0, 0, 1)), .03, BRASS, sides=8, part="Gloss")
    for dx, r in ((-.42, .13), (-.05, .16), (.32, .11)):
        hook = Vector((x + dx, 2.15, .2))
        room.tube([hook + Vector((0, .015, -.012)), hook + Vector((0, -.03, 0)), hook + Vector((0, -.07, .015))], [.006] * 3, IRON, sides=4,
                  flat=Vector((1, 0, 0)))
        top = hook - UP * .07
        room.rod(top, top - UP * .14, .012, lit(COPPER, .8), part="Gloss")
        centre = top - UP * (.14 + r) + Vector((0, 0, .03))
        room.tube([centre - Vector((0, 0, .015)), centre + Vector((0, 0, .02))], [r, r * .94], COPPER, sides=16, part="Gloss", flat=UP)
        room.disc(centre + Vector((0, 0, .021)), Vector((0, 0, 1)), r * .8, lit(COPPER, 1.2), sides=16, part="Gloss")


# A cushioned window seat under the living room's north window: a painted box with two panelled drawers, an oak top,
# a long seat cushion, two cushions against the window and a folded throw.
def window_seat(x):
    room.box((1.8, .08, .5), (x, FLOOR + .04, .27), lit(TRIM, .7), skip=("-y",))
    room.box((1.8, .36, .52), (x, .29, .28), PAINT, bevel=.012, shade=(.92, 1.04))
    for dx in (-.44, .44):
        room.front(x + dx - .4, .14, x + dx + .4, .44, .54, PAINT)
        room.tube([(x + dx - .07, .33, .57), (x + dx - .06, .31, .59), (x + dx + .06, .31, .59), (x + dx + .07, .33, .57)], [.009] * 4,
                  BRASS, sides=5, part="Gloss", flat=Vector((0, 0, 1)))
    room.box((1.86, .045, .58), (x, .49, .29), OAK, bevel=.012)
    room.box((1.76, .13, .52), (x, .575, .29), rgb(0x8a9a7b), bevel=.05, shade=(.85, 1.06))
    for dx in (-.6, -.2, .2, .6):
        room.nail((x + dx, .642, .29), UP, .012, lit(rgb(0x8a9a7b), .7))
    for cx, color, turn in ((x - .58, rgb(0xc8876a), .14), (x + .62, rgb(0xe3d4b5), -.1)):
        room.box((.42, .38, .14), (cx, .82, .14), color, spun(turn, "Z") @ spun(-.18, "X"), bevel=.06, shade=(.85, 1.08))
        room.box((.08, .08, .03), (cx, .82, .22), lit(color, .85), spun(turn, "Z") @ spun(-.18, "X"), bevel=.03)
    for k in range(3):
        room.box((.42, .028, .4), (x + .2, .655 + k * .028, .3), [rgb(0xd9c4a3), rgb(0x9c7a4c), rgb(0xd9c4a3)][k], bevel=.012)
    room.box((.42, .07, .016), (x + .2, .62, .5), rgb(0xd9c4a3), bevel=.008)


# A shelf of books on iron brackets over the stairs corner, with a bookend and a small potted plant.
def bookshelf():
    room.box((1.2, .05, .26), (1.55, 2.05, .13), OAK, bevel=.012, spread=.05)
    for dx in (-.5, .5):
        room.slab([(0, 0), (.22, 0), (.2, -.03), (.04, -.18), (0, -.2)], .025, (1.55 + dx, 2.025, 0), IRON, spun(-pi / 2), bevel=.004)
    x, k = 1.0, 0
    while x < 1.78:
        thick = .05 + pick.uniform(0, .05)
        tall = .22 + pick.uniform(0, .1)
        lean = .28 if k == 9 else 0
        color = BOOKS[k % len(BOOKS)]
        spin = spun(lean, "Z")
        at = Vector((x + thick / 2 + (tall * .14 if lean else 0), 2.075 + tall / 2 - (.02 if lean else 0), .12))
        room.box((thick, tall, .18), at, color, spin, bevel=.008, spread=.06)
        for y in (-.36, .36):
            room.box((thick + .004, .016, .17), at + spin.to_3x3() @ Vector((0, tall * y, .006)), lit(color, .7), spin, spread=0)
        room.box((thick - .012, tall - .016, .005), at + spin.to_3x3() @ Vector((0, 0, -.092)), rgb(0xefe6d2), spin, spread=0)
        x += thick + .004 + (.08 if k == 9 else 0)
        k += 1
    room.box((.03, .16, .14), (x + .02, 2.155, .12), IRON, bevel=.006, part="Gloss")
    room.pot((2.0, 2.075, .13), .07, CLAY[0])
    for k in range(6):
        a = tau * k / 6 + .3
        room.blob((2.0 + .06 * cos(a), 2.24 + .04 * (k % 2), .13 + .05 * sin(a)), (.05, .035, .05), lit(LEAF, .9 + .05 * (k % 3)),
                  sides=6, rings=2, lumps=.12)


# The ladder to the loft, leaning on the north wall in the stairs corner, with round rungs.
def ladder():
    lean = .32
    for dx in (-.3, .3):
        room.beam((.5 + dx, FLOOR - .02, .55 + tan(lean) * 1.55), (.5 + dx, 3.12, .55 - tan(lean) * 1.57), (.08, .07), OAK, wobble=.006)
    for k in range(9):
        y = .3 + k * .32
        z = .55 - tan(lean) * (y - 1.55)
        room.rod((.24, y, z), (.76, y, z), .022, lit(rgb(0x8d6643), 1 + .05 * (k % 3)), sides=7)
        for dx in (-.3, .3):
            room.box((.084, .05, .074), (.5 + dx, y, z), lit(OAK, .85), spun(-lean, "X"), bevel=.01)


# A woven rug before the hearth: a rust border, a cream field with a slate-blue band and a lozenge in its middle, and
# fringes at its ends; and a striped coir mat inside the front door.
def rugs():
    cx, cz, w, d = 3.5, 2.35, 2.8, 1.7
    room.box((w, .014, d), (cx, FLOOR + .007, cz), rgb(0xa65d43), bevel=.005, skip=("-y",), spread=.03)
    lift = FLOOR + .0145
    def frame(inset, width, color, y):
        x0, x1, z0, z1 = cx - w / 2 + inset, cx + w / 2 - inset, cz - d / 2 + inset, cz + d / 2 - inset
        for a, b, c, e in ((x0, x1, z0, z0 + width), (x0, x1, z1 - width, z1), (x0, x0 + width, z0 + width, z1 - width),
                           (x1 - width, x1, z0 + width, z1 - width)):
            room.flat([(a, c), (b, c), (b, e), (a, e)], y, color)
    room.flat([(cx - w / 2 + .16, cz - d / 2 + .16), (cx + w / 2 - .16, cz - d / 2 + .16), (cx + w / 2 - .16, cz + d / 2 - .16),
               (cx - w / 2 + .16, cz + d / 2 - .16)], lift, rgb(0xdccdb0))
    frame(.22, .05, rgb(0x7a8b9a), lift + .001)
    frame(.08, .03, rgb(0xc8876a), lift - .0005)
    for k, (r, color) in enumerate(((.5, rgb(0xa65d43)), (.36, rgb(0xdccdb0)), (.22, rgb(0x7a8b9a)), (.08, rgb(0xe3d4b5)))):
        room.flat([(cx - r * 1.5, cz), (cx, cz - r), (cx + r * 1.5, cz), (cx, cz + r)], lift + .001 * (k + 1), color)
    for side in (-1, 1):
        for k in range(4):
            dz = (k - 1.5) * .3
            room.flat([(cx + side * .95, cz + dz), (cx + side * 1.05, cz + dz - .07), (cx + side * 1.15, cz + dz),
                       (cx + side * 1.05, cz + dz + .07)], lift + .001, rgb(0x7a8b9a))
        for k in range(26):
            z = cz - d / 2 + .05 + k * (d - .1) / 25
            room.box((.08, .006, .012), (cx + side * (w / 2 + .035), FLOOR + .003, z), rgb(0xe3d4b5), spread=.04)
    mx, mz = 3.5, 5.55
    room.box((.9, .025, .55), (mx, FLOOR + .0125, mz), rgb(0x7a5a34), bevel=.008, skip=("-y",))
    for k in range(8):
        z0 = mz - .21 + k * .053
        room.flat([(mx - .38, z0), (mx + .38, z0), (mx + .38, z0 + .046), (mx - .38, z0 + .046)], FLOOR + .0255,
                  lit(rgb(0xb08a54), 1 + .07 * (k % 2)))


sconce(2.15, 1.95)
sconce(4.85, 1.95)
sconce(9.62, 2.05)
sconce(12.2, 2.05)
kitchen()
window_seat(6.1)
bookshelf()
rugs()
basket(2.14, .74)

room.layer = "Stove"
stove(HEARTH_X)

room.layer = "Hearth"
hearth(HEARTH_X)

room.layer = "Ladder"
ladder()

room.export()
