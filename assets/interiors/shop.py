from math import cos, pi, sin, sqrt, tau

from mathutils import Vector

from kit import UP, Room, decor, lit, rgb, spun

# The shop's fittings, in the plan of `frontend/src/interior/shop.ts`: one shop floor 10 wide and 6 deep, its north wall
# at z = 0 and the floor boards' top at y = .05. Shelves of the year's stock stand along the north wall either side of
# the window, the counter along the west wall from x = 0 to 3.95 at z = 2.52, the seed table under the window, and the
# season's displays on the tiles at DISPLAYS, each piece standing on its cloth at the display's height plus .03.
FLOOR = .05
BOARDS = (.1, .7, 1.3, 1.9, 2.5)
DISPLAYS = ((5, .5), (7, .72), (9, .5))
DISPLAY_Z = 2.5
PENDANTS = ((2, 2.5), (7.5, 2.5))

WOOD = rgb(0x9a7048)
TOP = rgb(0xb4875a)
DARK = rgb(0x6e4c30)
SAGE = rgb(0x7aa99f)
SAGE_LIGHT = rgb(0x93bdb3)
BRASS = rgb(0xc9a15a)
CREAM = rgb(0xf4ecdc)
AWNING = rgb(0xc4574d)
LINEN = rgb(0xe9e0cc)
SACKING = rgb(0xc9a874)
WICKER = rgb(0xb08a55)
SOIL = rgb(0x4a3426)
GLASS = rgb(0xd8e2dc)
PRESERVES = (rgb(0xd9952f), rgb(0xa8463c), rgb(0x8a9a5a), rgb(0xc98a2f), rgb(0x7d3a52))
PACKETS = (rgb(0xd9a3a8), rgb(0xe2c36b), rgb(0x8fb08a), rgb(0xc27a4a), rgb(0x8fa7bf), rgb(0xe8d9b0), rgb(0xb98fb0))
PICTURES = (rgb(0xc8463c), rgb(0xe8b83a), rgb(0x5d8a4a), rgb(0x8a5aa8), rgb(0xe07a3a))
BULBS = (rgb(0xc9a26b), rgb(0xa9744a), rgb(0xd8b98a), rgb(0x8f5a3a))
CHALK = rgb(0xe2ded2)
species = decor.species
X, Z = Vector((1, 0, 0)), Vector((0, 0, 1))

room = Room(4091)
pick = room.random


# A seed packet standing at x, y, z with its face towards +z, leant back by `lean`: a paper sleeve in its colour, a
# picture of the crop on its upper half and a printed name band under it.
def packet(x, y, z, color, lean=0, wide=.11, tall=.16, turn=0):
    spin = spun(turn) @ spun(-lean, "X")
    at = Vector((x, y, z))
    up = spin.to_3x3() @ UP
    out = spin.to_3x3() @ Z
    room.box((wide, tall, .012), at + up * tall / 2, color, spin, bevel=.002, spread=.05)
    room.box((wide * .74, tall * .4, .002), at + up * tall * .64 + out * .007, pick.choice(PICTURES), spin, spread=.08)
    room.box((wide * .74, tall * .12, .002), at + up * tall * .3 + out * .007, CREAM, spin, spread=0)


# A glass jar of preserves or honey at x, y, z: a shouldered body showing its fill, a lid under a gingham cover tied with
# twine, and a paper label on its front.
def jar(x, y, z, fill, tall, wide):
    room.lathe([(wide * .9, y, lit(GLASS, .9)), (wide, y + .01, fill), (wide, y + tall * .75, fill), (wide * .9, y + tall * .86, lit(fill, 1.15)),
                (wide * .72, y + tall * .9, lit(GLASS, 1.05)), (wide * .72, y + tall, GLASS)], (x, 0, z), sides=10, part="Gloss")
    cover = pick.choice((CREAM, rgb(0xd65a4a), rgb(0x8fa7bf)))
    room.lathe([(wide * .82, y + tall - .01, lit(cover, .85)), (wide * .86, y + tall + .004, cover), (wide * .74, y + tall + .018, lit(cover, 1.05)),
                (.002, y + tall + .022, lit(cover, 1.08))], (x, 0, z), sides=10)
    room.lathe([(wide * .76, y + tall - .008, rgb(0xd8c08e)), (wide * .76, y + tall + .002, rgb(0xd8c08e))], (x, 0, z), sides=10)
    room.box((wide * 1.2, tall * .32, .004), (x, y + tall * .42, z + wide + .001), CREAM, bevel=.001, spread=.02)


# Open shelves on the north wall from `x0` to `x1`, stocked for the whole year: sacks of compost and big pots on the
# floor board, nested pots and watering cans above, jars of honey and preserves, trays of seed packets, and baskets on
# top.
def shelves(x0, x1, seed):
    for x in (x0 + .03, (x0 + x1) / 2, x1 - .03):
        for z in (.04, .42):
            room.board((.06, 2.56, .06), (x, 1.28, z), DARK, wobble=.003, bevel=.01)
        room.board((.04, .06, .44), (x, .4, .23), DARK, wobble=.004, bevel=.008)
    for k, y in enumerate(BOARDS):
        room.board((x1 - x0 + .02, .04, .46), ((x0 + x1) / 2, y, .23), lit(WOOD, 1 + pick.uniform(-.05, .05)), wobble=0, bevel=.007, spread=.03)
        room.board((x1 - x0 + .02, .05, .02), ((x0 + x1) / 2, y - .02, .455), lit(WOOD, .9), wobble=0, bevel=.005)
    k, x = seed, x0 + .35
    while x < x1 - .2:
        if k % 2:
            room.sack((x, BOARDS[0] + .02, .24), (.42, .44, .3), lit(SACKING, 1 + pick.uniform(-.06, .06)), fill=SOIL, turn=pick.uniform(-.15, .15),
                      band=pick.choice((rgb(0x6f8a56), rgb(0xa65d43), rgb(0x5f7468))))
        else:
            room.terracotta((x, BOARDS[0] + .02, .24), .19, stack=2, sides=16)
        x += .62
        k += 1
    k, x = seed, x0 + .25
    while x < x1 - .15:
        if k % 4 == 1:
            room.can((x - .08, BOARDS[1] + .02, .24), side=1 if k % 8 == 1 else -1, color=pick.choice((rgb(0xa7b0b2), rgb(0x7f9a8c), rgb(0xb8734a))))
        elif k % 4 != 2:
            room.terracotta((x, BOARDS[1] + .02, .24), .11, stack=1 + k % 3)
        x += .42
        k += 1
    k, x = seed, x0 + .18
    while x < x1 - .1:
        jar(x, BOARDS[2] + .02, .24, PRESERVES[k % len(PRESERVES)], .13 + pick.uniform(0, .07), .055 + pick.uniform(0, .015))
        x += .2 + pick.uniform(0, .04)
        k += 1
    x = x0 + .1
    while x < x1 - .5:
        wide = .62
        room.board((wide, .07, .3), (x + wide / 2, BOARDS[3] + .055, .24), lit(WOOD, 1.08), wobble=.004, bevel=.006)
        for j in range(5):
            packet(x + .07 + j * .12, BOARDS[3] + .04, .2 + (j % 2) * .02, PACKETS[(seed + j + int(x * 3)) % len(PACKETS)], lean=.18 + pick.uniform(-.06, .06),
                   turn=pick.uniform(-.06, .06))
        x += wide + .1
    x = x0 + .45
    while x < x1 - .3:
        room.basket((x, BOARDS[4] + .02, .24), (.62, .24, .34), lit(WICKER, 1 + pick.uniform(-.06, .06)))
        x += .9


# The counter along the west wall: sage panelled doors under an oak top, an awning-striped valance scalloped under its
# lip, a brass scale with its weights, a wooden till, an open ledger with a pencil, a bell, and a crate of seed packets.
def counter():
    x0, x1, z = 0, 3.95, 2.52
    front = z + .31
    room.box((x1 - x0, .1, .56), ((x0 + x1) / 2, FLOOR + .05, z), lit(DARK, .8), skip=("-y",))
    room.box((x1 - x0, .82, .62), ((x0 + x1) / 2, .54, z), SAGE, bevel=.012, shade=(.9, 1.04))
    for k in range(5):
        cx = .4 + k * .78
        room.front(cx - .34, .16, cx + .34, .72, front, SAGE_LIGHT)
        room.knob(cx + (.25 if k % 2 else -.25), .62, front + .03, BRASS)
    for k in range(4):
        room.box((x1 - x0 + .06, .03, .19), ((x0 + x1) / 2, .99, z - .27 + k * .18 + .04), lit(TOP, 1 + .05 * ((k * 3) % 4 - 1.5)), bevel=.008,
                 spread=.04)
    room.box((x1 - x0 + .06, .05, .04), ((x0 + x1) / 2, .965, front + .07), lit(TOP, .9), bevel=.01)
    for k in range(13):
        color = CREAM if k % 2 else AWNING
        room.slab([(-.15, 0), (.15, 0), (.15, -.12), (.1, -.15), (0, -.165), (-.1, -.15), (-.15, -.12)], .012, (.15 + k * .3, .95, front + .095),
                  color, bevel=.002)
    room.box((.36, .05, .24), (.55, 1.045, z), lit(BRASS, .9), bevel=.015, part="Gloss")
    room.rod((.55, 1.07, z), (.55, 1.24, z), .022, BRASS, part="Gloss")
    room.lathe([(.04, 1.24, BRASS), (.15, 1.27, lit(BRASS, 1.1)), (.17, 1.3, lit(BRASS, 1.2)), (.16, 1.3, lit(BRASS, .8)), (.13, 1.275, lit(BRASS, .75))],
               (.55, 0, z), sides=20, part="Gloss")
    for k, (r, tall) in enumerate(((.028, .05), (.022, .04), (.017, .032))):
        room.lathe([(r, 1.02, BRASS), (r, 1.02 + tall, lit(BRASS, 1.1)), (r * .4, 1.025 + tall, BRASS), (r * .45, 1.04 + tall, lit(BRASS, 1.2)),
                    (.001, 1.045 + tall, BRASS)], (.24 + k * .07, 0, z + .14), sides=10, part="Gloss")
    room.box((.5, .2, .36), (1.45, 1.12, z - .05), DARK, bevel=.015, shade=(.85, 1.05))
    room.box((.5, .04, .37), (1.45, 1.235, z - .05), WOOD, spun(-.1, "X"), bevel=.01)
    room.front(1.25, 1.04, 1.65, 1.17, z + .13, lit(DARK, 1.15), rail=.03)
    room.knob(1.45, 1.105, z + .165, BRASS, .016)
    room.box((.58, .02, .4), (2.4, 1.04, z + .02), rgb(0x5a6f63), bevel=.006)
    for side in (-1, 1):
        page = spun(side * -.07, "Z")
        room.box((.27, .014, .36), (2.4 + side * .14, 1.06, z + .02), lit(CREAM, .98), page, bevel=.003, spread=.02)
        for k in range(6):
            room.box((.18, .002, .006), (2.4 + side * .14, 1.068, z - .1 + k * .045), rgb(0x8a8a8a), page, spread=0)
    room.rod((2.2, 1.07, z + .2), (2.42, 1.07, z + .26), .006, rgb(0xd9a03a), sides=6)
    room.lathe([(.02, 1.03, BRASS), (.075, 1.035, lit(BRASS, .9)), (.07, 1.06, BRASS), (.045, 1.1, lit(BRASS, 1.15)), (.025, 1.12, BRASS),
                (.012, 1.14, lit(BRASS, 1.2)), (.012, 1.16, BRASS), (.001, 1.165, BRASS)], (3.0, 0, z + .1), sides=14, part="Gloss")
    room.crate((3.5, 1.03, z - .04), (.42, .16, .28), WOOD, slats=2)
    for k in range(6):
        packet(3.33 + k * .068, 1.06, z - .08 + (k % 2) * .06, PACKETS[(k + 2) % len(PACKETS)], lean=.2, wide=.06, tall=.14, turn=(k - 2.5) * .06)


# A table of seed packets on a sloped rack under the north window, baskets of bulbs beneath.
def seed_table():
    x0, x1 = 4.12, 5.88
    for k in range(3):
        room.board((x1 - x0, .06, .2), (5, .78, .04 + (k + .5) * .2), lit(TOP, 1 + .05 * (k - 1)), wobble=.003, bevel=.008, spread=.03)
    for x in (x0 + .06, x1 - .06):
        for z in (.08, .58):
            room.board((.06, .76, .06), (x, .4, z), DARK, wobble=.005, bevel=.01)
        room.board((.04, .06, .46), (x, .2, .33), DARK, wobble=.004)
    tilt = spun(-.55, "X")
    at = Vector((5, .98, .3))
    room.box((1.6, .5, .04), at, WOOD, tilt, bevel=.01)
    for side in (-1, 1):
        room.slab([(0, 0), (.42, 0), (0, .26)], .03, (5 + side * .8, .81, .55), DARK, spun(pi / 2) @ spun(pi, "Y"), bevel=.006)
    for r in range(3):
        rail = at + tilt.to_3x3() @ Vector((0, -.22 + r * .16, .035))
        room.box((1.6, .03, .05), rail, DARK, tilt, bevel=.008)
        for c in range(7):
            base = at + tilt.to_3x3() @ Vector((-.66 + c * .22, -.2 + r * .16, .03))
            packet(base.x, base.y, base.z, PACKETS[(r * 3 + c) % len(PACKETS)], lean=.55 + pick.uniform(-.05, .05), wide=.16, tall=.14)
    for x, color in ((4.55, 0), (5.45, 1)):
        def bulbs(cx, y, cz, w, d, color=color):
            for k in range(14):
                bx, bz = cx - w / 2 + .07 + (k % 5) * (w - .14) / 4, cz - d / 2 + .07 + (k // 5) * (d - .14) / 2
                tone = BULBS[(k + color * 2) % len(BULBS)]
                room.lathe([(.01, y - .02, lit(tone, .7)), (.04, y, tone), (.045, y + .03, lit(tone, 1.1)), (.025, y + .06, tone), (.004, y + .09, lit(tone, .8))],
                           (bx + pick.uniform(-.015, .015), 0, bz + pick.uniform(-.015, .015)), sides=7)

        room.basket((x, FLOOR, .34), (.6, .24, .42), lit(WICKER, 1 + color * .06), fill=bulbs)


# A slatted crate for one of the season's pieces at tile x, under a linen cloth whose top is the display's height
# plus .03, its skirt hanging in pleats over the front and sides, a green band round it and a price card at its corner.
def display(x, tall):
    cx, cz = x + .5, DISPLAY_Z
    room.crate((cx, FLOOR, cz), (.8, tall - FLOOR, .8), WOOD, slats=max(2, round(tall / .2)))
    room.box((.8, .02, .8), (cx, tall - .01, cz), lit(WOOD, .9))
    room.box((.9, .03, .9), (cx, tall + .015, cz), LINEN, bevel=.008, spread=.02)
    for ax, az in ((0, 1), (1, 0), (-1, 0)):
        def on(u, out, y):
            return (cx + (u if az else ax * out), y, cz + (az * out if az else u))

        room.box((.9, .17, .01) if az else (.01, .17, .9), on(0, .452, tall - .07), lit(LINEN, .96), bevel=.003, spread=.02)
        for k in range(4):
            u = -.33 + k * .22 + pick.uniform(-.02, .02)
            room.box((.07, .165, .008) if az else (.008, .165, .07), on(u, .459, tall - .072), lit(LINEN, 1.04), bevel=.003, spread=.02)
        room.box((.912, .03, .008) if az else (.008, .03, .912), on(0, .468, tall - .12), rgb(0x6f8a56), spread=0)
    card = spun(-.35, "X")
    room.rod((cx + .22, tall + .03, cz + .38), (cx + .22, tall + .1, cz + .36), .004, DARK, sides=4)
    room.box((.16, .1, .008), (cx + .22, tall + .12, cz + .355), CREAM, card, bevel=.002)
    room.box((.1, .012, .002), (cx + .22, tall + .13, cz + .36), rgb(0x3b4340), card, spread=0)


# A pendant lamp on a cord from the ceiling at x, z: an enamel cap, a lit shade under it and a rim round its edge.
def pendant(x, z):
    room.rod((x, 3.0, z), (x, 2.56, z), .007, rgb(0x2e2a28), sides=5)
    room.lathe([(.07, 2.95, BRASS), (.07, 2.97, lit(BRASS, 1.1)), (.05, 3.0, BRASS)], (x, 0, z), sides=12, part="Gloss")
    room.lathe([(.03, 2.48, rgb(0x4f6b5a)), (.06, 2.5, rgb(0x4f6b5a)), (.07, 2.53, lit(rgb(0x4f6b5a), 1.15)), (.03, 2.57, rgb(0x4f6b5a)),
                (.012, 2.57, rgb(0x2e2a28))], (x, 0, z), sides=14, part="Gloss")
    room.band([(.24, 2.3, CREAM), (.2, 2.37, CREAM), (.13, 2.44, CREAM), (.09, 2.48, CREAM)], (x, 0, z), sides=22, part="Lamp", cap=True)
    room.band([(.245, 2.295, rgb(0x4f6b5a)), (.245, 2.312, rgb(0x4f6b5a))], (x, 0, z), sides=22, part="Gloss")


# A slate on the east wall in an oak frame with a chalk ledge, chalked with a sprout and the week's prices. On the east
# wall x is 10 less how far into the room, and z how far along it.
def chalkboard():
    z0, z1, y0, y1 = .9, 2.2, 1.3, 2.2
    for z in (z0 + .035, z1 - .035):
        room.board((.04, y1 - y0, .07), (9.98, (y0 + y1) / 2, z), DARK, wobble=0, bevel=.01)
    for y in (y0 + .035, y1 - .035):
        room.board((.04, .07, z1 - z0), (9.98, y, (z0 + z1) / 2), DARK, wobble=0, bevel=.01)
    room.box((.02, y1 - y0 - .1, z1 - z0 - .1), (9.985, (y0 + y1) / 2, (z0 + z1) / 2), rgb(0x3b4340), spread=.03)
    room.board((.08, .025, z1 - z0 - .1), (9.94, y0 + .06, (z0 + z1) / 2), DARK, wobble=0, bevel=.006)
    room.box((.015, .015, .08), (9.92, y0 + .08, 1.9), CHALK, bevel=.004)
    room.tube([Vector((9.972, 1.62, 1.25)), Vector((9.972, 1.75, 1.25)), Vector((9.972, 1.85, 1.24))], [.006] * 3, CHALK, sides=3, flat=Z)
    for side in (-1, 1):
        room.tube([Vector((9.972, 1.78, 1.25)), Vector((9.972, 1.83, 1.25 + side * .06)), Vector((9.972, 1.79, 1.25 + side * .1))], [.006, .007, .004],
                  CHALK, sides=3, flat=X)
    for k in range(5):
        y = 2.04 - k * .12
        a = 1.12 + pick.uniform(0, .05) + (.25 if k > 1 else .3)
        b = a + .3 + pick.uniform(0, .25) if k > 1 else 2.0
        room.box((.003, .018, b - a), (9.973, y, (a + b) / 2), CHALK, spread=.06)
        if k > 1:
            room.box((.003, .018, .12), (9.973, y, 2.0), CHALK, spread=.06)


# A woven runner from the door to the displays, a coir mat inside the door, a lemon tree in flower and fruit in a big
# pot by the east window, its crown filled out with leaves, and crates stacked by the west wall with a basket of bulbs
# on top.
def floor_things():
    cx, cz, w, d = 5.5, 4.2, 1.1, 2.2
    room.box((w, .014, d), (cx, FLOOR + .007, cz), rgb(0xb7765a), bevel=.005, skip=("-y",), spread=.03)
    lift = FLOOR + .0145
    room.flat([(cx - w / 2 + .07, cz - d / 2 + .07), (cx + w / 2 - .07, cz - d / 2 + .07), (cx + w / 2 - .07, cz + d / 2 - .07),
               (cx - w / 2 + .07, cz + d / 2 - .07)], lift, rgb(0xe3d4b5))
    for k in range(9):
        z = cz - d / 2 + .2 + k * .225
        room.flat([(cx - w / 2 + .07, z), (cx + w / 2 - .07, z), (cx + w / 2 - .07, z + .07), (cx - w / 2 + .07, z + .07)], lift + .001,
                  rgb(0xc98c6c) if k % 2 else rgb(0x8fa38a))
    for side in (-1, 1):
        for k in range(14):
            room.box((.012, .006, .07), (cx - w / 2 + .07 + k * (w - .14) / 13, FLOOR + .003, cz + side * (d / 2 + .03)), rgb(0xe3d4b5), spread=.04)
    room.box((.9, .025, .5), (5.5, FLOOR + .0125, 5.6), rgb(0x7a5a34), bevel=.008, skip=("-y",))
    for k in range(7):
        z0 = 5.6 - .2 + k * .057
        room.flat([(5.12, z0), (5.88, z0), (5.88, z0 + .05), (5.12, z0 + .05)], FLOOR + .0255, lit(rgb(0xb08a54), 1 + .07 * (k % 2)))
    px, pz = 9.5, 5.45
    room.lathe([(.26, FLOOR, lit(rgb(0xb4603f), .8)), (.3, FLOOR + .015, rgb(0xb4603f)), (.3, FLOOR + .03, lit(rgb(0xb4603f), 1.1)), (.24, FLOOR + .03, rgb(0x8a4a30))],
               (px, 0, pz), sides=24)
    room.lathe([(.2, FLOOR + .03, lit(rgb(0xc0704a), .78)), (.28, .45, rgb(0xc0704a)), (.32, .46, lit(rgb(0xc0704a), 1.08)), (.32, .54, lit(rgb(0xc0704a), 1.12)),
                (.29, .55, rgb(0xc0704a)), (.27, .52, SOIL), (.02, .52, SOIL)], (px, 0, pz), sides=24)
    for k in range(6):
        a = tau * k / 6 + .3
        room.blob((px + .2 * cos(a), .525, pz + .15 * sin(a)), (.03, .012, .03), rgb(0xd8c7a0), sides=5, rings=2, lumps=.2)
    room.grown(lambda plant: species.lemon_tree(plant, "blooming", "fruit", seed=409, height=1.45), (px, .52, pz), turn=.6)
    for k in range(34):
        up = .85 - 1.4 * (k + .5) / 34
        a = k * 2.4
        out = Vector((sqrt(1 - up * up) * cos(a), up, sqrt(1 - up * up) * sin(a)))
        room.leaf(Vector((px, 1.52, pz)) + Vector((out.x * .34, out.y * .28, out.z * .34)), out + UP * .4, .15 + pick.uniform(0, .03), rgb(0x1f4d24),
                  rgb(0x5a9a3c), outline=species.CITRUS, spokes=6, rings=2, width=.9, droop=.2)
    room.crate((.45, FLOOR, 5.45), (.62, .26, .5), WOOD)
    room.crate((.44, FLOOR + .27, 5.44), (.56, .24, .46), lit(WOOD, 1.08))

    def cones(x, y, z, w, d):
        for k in range(8):
            bx, bz = x - w / 2 + .07 + (k % 4) * (w - .14) / 3, z - d / 2 + .07 + (k // 4) * (d - .14)
            room.lathe([(.035, y, rgb(0x6b4a2f)), (.045, y + .03, rgb(0x8a6440)), (.03, y + .07, rgb(0x7a5636)), (.004, y + .09, rgb(0x5a3e28))],
                       (bx, 0, bz), sides=7)

    room.basket((.45, FLOOR + .52, 5.45), (.42, .16, .34), WICKER, fill=cones)


shelves(.08, 3.92, 0)
shelves(6.08, 9.92, 3)
counter()
seed_table()
for x, tall in DISPLAYS:
    display(x, tall)
chalkboard()
floor_things()
for x, z in PENDANTS:
    pendant(x, z)

room.export()
