from math import cos, pi, sin, tau

from mathutils import Vector

from kit import UP, Room, decor, lit, rgb, spun

# The shed's fittings, in the plan of `frontend/src/interior/shed.ts`: one workshop 8 wide and 5 deep, its north wall at
# z = 0 and the brick floor's top at y = .05. The workbench stands under the north window from x = 2.08 to 5.92, open
# shelves either side of it at x = 1 and 7 with their boards at BOARDS (stored pieces stand on the middle three, so those
# stay clear), the tools hang on the west wall, sacks and pots stand by the east wall and a crate of seed potatoes in the
# south-west corner.
FLOOR = .05
BOARDS = (.1, .72, 1.34, 1.96, 2.48)
SHELF_XS = (1, 7)
LAMP_XS = (2.65, 5.35)

PINE = rgb(0xb4875a)
WOOD = rgb(0x9a7048)
DARK = rgb(0x6e4c30)
SOIL = rgb(0x4a3426)
COMPOST = rgb(0x6a4c34)
SACKING = rgb(0xb79d70)
TWINE = rgb(0xd8c08e)
IRON = rgb(0x3c3834)
STEEL = rgb(0x8f979a)
ASH = rgb(0xa98257)
WICKER = rgb(0xb08a55)
HOSE = rgb(0x5f7d4a)
SPROUT = (rgb(0x4f7a32), rgb(0x8fbf5a))
HERBS = ((rgb(0x5f6e48), rgb(0x9aa978)), (rgb(0x6c7a4a), rgb(0xa8ad7c)), (rgb(0x55663f), rgb(0x8a9a6a)), (rgb(0x6f7650), rgb(0xa3a17a)))
POTATO = (rgb(0xc9a26b), rgb(0xb88c58), rgb(0xd3b07a))
species = decor.species
X, Z = Vector((1, 0, 0)), Vector((0, 0, 1))

room = Room(409)
pick = room.random


# A trowel: a pointed steel blade on a turned ash handle, from its tip at `tip` along `along`.
def trowel(tip, along, flat):
    tip, along, flat = Vector(tip), Vector(along).normalized(), Vector(flat).normalized()
    across = along.cross(flat).normalized()
    blade = [tip, tip + along * .07 + across * .035, tip + along * .13 + across * .03, tip + along * .13 - across * .03, tip + along * .07 - across * .035]
    room.face(blade, [lit(STEEL, 1.1), STEEL, lit(STEEL, .85), lit(STEEL, .85), STEEL], part="Gloss")
    room.face(blade[::-1], [lit(STEEL, .7)] * 5, part="Gloss")
    neck = tip + along * .13
    room.rod(neck, neck + along * .05 + flat * .015, .006, STEEL, part="Gloss")
    room.tube([neck + along * .05 + flat * .015, neck + along * .09 + flat * .015, neck + along * .15 + flat * .015],
              [.014, .017, .013], ASH, sides=7, flat=flat)


# A seed tray of black cells, each with a seedling's first two leaves up out of its compost.
def seed_tray(x, y, z):
    room.box((.72, .06, .42), (x, y + .03, z), rgb(0x2f2c28), bevel=.008, part="Gloss")
    for r in range(3):
        for c in range(5):
            cx, cz = x - .28 + c * .14, z - .12 + r * .12
            room.box((.12, .006, .1), (cx, y + .058, cz), lit(SOIL, 1 + pick.uniform(-.08, .08)), skip=("-y",), spread=0)
            base = Vector((cx, y + .062, cz))
            turn = pick.uniform(0, tau)
            room.rod(base, base + Vector((0, .035, 0)), .003, SPROUT[0], sides=4)
            for k in range(2):
                a = turn + pi * k
                room.leaf(base + Vector((0, .035, 0)), Vector((cos(a), .5, sin(a))), .035 + pick.uniform(0, .01), *SPROUT,
                          outline=species.COTYLEDON, spokes=6, rings=2, width=.9, droop=.05)


# The workbench under the north window: a top of four planks on square legs with stretchers and a slatted shelf below,
# a splash board behind; on top a crumbly mound of potting compost with a trowel in it, a seed tray of seedlings,
# stacked pots and a can, and below sacks, big pots and a bucket.
def workbench():
    x0, x1 = 2.08, 5.92
    mid = (x0 + x1) / 2
    for k in range(4):
        room.board((x1 - x0, .07, .178), (mid, .905, .03 + (k + .5) * .185), lit(PINE, 1 + .05 * ((k * 3) % 4 - 1.5)), wobble=.004, bevel=.008,
                   spread=.04)
    room.board((x1 - x0 - .04, .11, .03), (mid, .815, .755), WOOD, wobble=.003, bevel=.006)
    room.board((x1 - x0, .22, .035), (mid, 1.0, .02), WOOD, wobble=.003, bevel=.008)
    for x in (x0 + .08, x1 - .08):
        for z in (.1, .68):
            room.board((.08, .86, .08), (x, .45, z), DARK, wobble=.006, bevel=.012)
        room.board((.05, .07, .5), (x, .3, .39), DARK, wobble=.004, bevel=.008)
        room.nail((x, .3, .1 + .045), (0, 0, 1), .009)
    room.board((x1 - x0 - .2, .07, .04), (mid, .3, .1), DARK, wobble=.003, bevel=.008)
    for k in range(5):
        room.board((x1 - x0 - .14, .03, .11), (mid, .225, .17 + k * .12), lit(WOOD, 1 + .04 * (k % 2)), wobble=.006, bevel=.005)
    room.blob((2.95, .88, .38), (.32, .34, .24), lit(COMPOST, .95), sides=14, rings=6, lumps=.1)
    for k in range(16):
        a = tau * k / 16 + pick.uniform(-.2, .2)
        up = pick.uniform(.2, .8)
        room.blob((2.95 + .3 * cos(a) * (1 - up * .5), .9 + .3 * up, .38 + .22 * sin(a) * (1 - up * .5)), (.04, .028, .035),
                  lit(COMPOST, .92 + pick.uniform(0, .1)), sides=6, rings=2, lumps=.3)
    for k in range(12):
        a = pick.uniform(0, tau)
        r = pick.uniform(.34, .48)
        room.blob((2.95 + r * cos(a), .945, .38 + r * .7 * sin(a)), (.022, .014, .02), lit(COMPOST, 1.05), sides=5, rings=2, lumps=.2)
    trowel((3.1, 1.06, .42), (.35, 1, .25), (0, 0, 1))
    seed_tray(4.55, .94, .4)
    room.terracotta((3.65, .94, .3), .11, stack=4)
    room.terracotta((3.88, .94, .58), .085, soil=SOIL)
    room.leaf(Vector((3.88, 1.05, .58)), Vector((.4, 1, .2)), .07, *SPROUT, outline=species.CITRUS, spokes=6, rings=2)
    room.leaf(Vector((3.88, 1.05, .58)), Vector((-.4, 1, -.1)), .06, *SPROUT, outline=species.CITRUS, spokes=6, rings=2)
    room.can((5.3, .94, .42))
    room.lathe([(.05, .94, rgb(0x9c7a4c)), (.05, .95, TWINE), (.055, .99, lit(TWINE, 1.08)), (.05, 1.03, TWINE), (.05, 1.04, rgb(0x9c7a4c)),
                (.012, 1.04, rgb(0x5a4632))], (5.74, 0, .2), sides=12)
    room.tube([(5.79, 1.0, .2), (5.84, .96, .26), (5.86, .945, .36)], [.003] * 3, TWINE, sides=3)
    for x, turn in ((2.55, .1), (3.2, -.15)):
        room.sack((x, .24, .37), (.5, .42, .36), lit(SACKING, 1 + turn), fill=SOIL, turn=turn, band=rgb(0x6f8a56) if turn > 0 else None)
    room.terracotta((4.3, .24, .36), .19, stack=3, sides=16)
    room.bucket((5.2, .24, .38), .16, .28, fill=rgb(0x8a6a45))


# Open shelves on the north wall at `x`, of sawn boards on four posts with a cross brace behind: a sack and pots on the
# lowest board, baskets on the top one, and the three boards between kept clear for what is stored.
def shelves(x):
    for dx in (-.88, .88):
        for z in (.04, .42):
            room.board((.06, 2.54, .06), (x + dx, 1.27, z), DARK, wobble=.003, bevel=.01)
        for y in (.4, 2.2):
            room.board((.04, .06, .44), (x + dx, y, .23), DARK, wobble=.004, bevel=.008)
    for y in BOARDS:
        room.board((1.84, .04, .46), (x, y, .23), lit(WOOD, 1 + pick.uniform(-.06, .06)), wobble=0, bevel=.007, spread=.03)
        room.board((1.84, .05, .02), (x, y - .02, .455), lit(WOOD, .9), wobble=0, bevel=.005)
        for dx in (-.88, .88):
            room.nail((x + dx, y, .468), (0, 0, 1), .008)
    for a, b in (((-.85, .14), (.85, 2.45)), ((.85, .14), (-.85, 2.45))):
        room.beam((x + a[0], a[1], .012), (x + b[0], b[1], .012), (.05, .015), lit(DARK, 1.1), wobble=0)
    room.sack((x - .5, .12, .24), (.48, .34, .32), SACKING, fill=rgb(0xd9c48f), turn=.12, band=rgb(0xa65d43))
    room.terracotta((x + .15, .12, .24), .14, stack=3)
    room.terracotta((x + .62, .12, .26), .13)
    for dx, wide in ((-.48, .5), (.3, .62)):
        room.basket((x + dx, BOARDS[4] + .02, .24), (wide, .22, .34), lit(WICKER, 1 + dx * .1))


# A bunch of herbs hung head down by twine from the rail at x, `y`.
def herbs(x, y, colors):
    room.rod((x, y, .16), (x, y - .1, .16), .004, TWINE, sides=4)
    knot = Vector((x, y - .12, .16))
    room.lathe([(.018, knot.y - .02, TWINE), (.022, knot.y, lit(TWINE, 1.1)), (.016, knot.y + .02, TWINE)], (x, 0, .16), sides=6)
    for k in range(9):
        a = tau * k / 9 + pick.uniform(-.3, .3)
        spread = Vector((cos(a) * .35, -1, sin(a) * .35))
        stem = knot + Vector((0, -.02, 0))
        room.rod(stem, stem + spread.normalized() * .08, .003, rgb(0x6b6a3c), sides=3)
        for j in range(3):
            base = stem + spread.normalized() * (.05 + j * .05)
            room.leaf(base, Vector((cos(a + j) * .6, -1, sin(a + j) * .6)), .06 + pick.uniform(0, .02), *colors, outline=species.PEPPER,
                      spokes=6, rings=2, width=.7, droop=.05)


# The long-handled tools hung head up from pegs on a board on the west wall, then shears, a hand trowel and a coiled
# hose. On the west wall x is how far into the room and z how far along it.
def tool_wall():
    for k in range(9):
        z0 = .9 + k * 3.3 / 9
        room.board((.025, 1.75, 3.3 / 9 - .01), (.016, 1.2, z0 + 3.3 / 18), lit(rgb(0xd9bf94), 1 + .06 * ((k * 5) % 3 - 1)), wobble=0, bevel=.004,
                   spread=.03)
    for y in (.33, 2.08):
        room.board((.04, .06, 3.36), (.04, y, 2.55), DARK, wobble=0, bevel=.008)
    room.board((.05, .09, 3.1), (.065, 1.92, 2.45), DARK, wobble=0, bevel=.01)
    for k, head in enumerate(("spade", "fork", "rake", "hoe")):
        z = 1.25 + k * .48
        room.rod((.07, 1.86, z), (.18, 1.88, z), .012, IRON, part="Gloss")
        room.tube([(.16, .6, z), (.16, 1.3, z), (.16, 1.8, z)], [.02, .021, .019], lit(ASH, 1 + .05 * k), sides=7, flat=Z)
        if head == "spade":
            room.tube([(.16, 1.8, z), (.16, 1.86, z)], [.019, .024], ASH, sides=7, flat=Z)
            room.tube([(.16, 1.86, z - .06), (.16, 1.95, z - .05), (.16, 1.95, z + .05), (.16, 1.86, z + .06)], [.012] * 4, lit(ASH, .9), sides=5,
                      flat=X)
            room.tube([(.16, .56, z), (.16, .62, z)], [.024, .02], STEEL, sides=7, part="Gloss", flat=Z)
            room.slab([(-.1, .02), (.1, .02), (.1, -.22), (.06, -.27), (-.06, -.27), (-.1, -.22)], .012, (.16, .56, z), STEEL, spun(pi / 2),
                      bevel=.003, part="Gloss")
        elif head == "fork":
            room.box((.025, .025, .2), (.16, .58, z), STEEL, bevel=.006, part="Gloss")
            for t in range(4):
                dz = -.075 + t * .05
                room.tube([(.16, .58, z + dz), (.16, .45, z + dz), (.165, .32, z + dz * 1.05), (.175, .3, z + dz * 1.05)], [.007, .007, .006, .003], STEEL,
                          sides=4, part="Gloss", flat=Z)
        elif head == "rake":
            room.box((.03, .03, .44), (.16, .6, z), IRON, bevel=.006, part="Gloss")
            for t in range(9):
                room.tube([(.16, .59, z - .2 + t * .05), (.17, .52, z - .2 + t * .05), (.185, .5, z - .2 + t * .05)], [.006, .005, .003], IRON, sides=4,
                          part="Gloss", flat=Z)
        else:
            room.rod((.16, .62, z), (.2, .52, z), .01, IRON, part="Gloss")
            room.slab([(-.09, 0), (.09, 0), (.08, -.1), (-.08, -.1)], .008, (.2, .52, z), IRON, spun(pi / 2) @ spun(-.3, "X"), bevel=.002,
                      part="Gloss")
    for side in (-1, 1):
        room.slab([(0, 0), (.015, .17), (-.01, .2), (-.02, .02)], .006, (.1, 1.42, 3.25 + side * .015), STEEL, spun(pi / 2) @ spun(side * .12, "Z"),
                  part="Gloss")
        room.tube([(.1, 1.4, 3.25 + side * .01), (.1, 1.33, 3.25 + side * .05), (.1, 1.25, 3.25 + side * .06)], [.016, .018, .015],
                  rgb(0xa65d43), sides=6, flat=X)
    room.rod((.05, 1.66, 3.5), (.11, 1.66, 3.5), .006, IRON, part="Gloss")
    trowel((.11, 1.36, 3.5), (0, 1, 0), (1, 0, 0))
    coil = []
    for k in range(57):
        a = tau * 2.5 * k / 56
        coil.append(Vector((.1 + .018 * k / 56 * 2, 1.45 + .2 * sin(a), 3.95 + .2 * cos(a))))
    room.tube(coil, [.032] * len(coil), HOSE, sides=7, flat=UP)
    room.tube([coil[-1], coil[-1] + Vector((.03, -.2, .02)), Vector((.16, 1.02, 4.05))], [.032, .032, .03], HOSE, sides=7, flat=X)
    room.lathe([(.03, 1.0, rgb(0xb08d57)), (.036, 1.02, lit(rgb(0xb08d57), 1.2)), (.03, 1.05, rgb(0xb08d57))], (.16, 0, 4.05), sides=8, part="Gloss")
    room.rod((.05, 1.66, 3.95), (.13, 1.66, 3.95), .01, IRON, part="Gloss")


# Compost sacks by the east wall, a stack of big pots and a bucket by them, a crate of seed potatoes in the south-west
# corner, and a coir mat inside the door.
def floor_things():
    room.sack((7.55, FLOOR, 3.35), (.55, .62, .42), SACKING, fill=SOIL, turn=.08, band=rgb(0x6f8a56))
    room.sack((7.42, FLOOR, 3.78), (.52, .5, .4), lit(SACKING, .92), turn=.4)
    room.terracotta((7.45, FLOOR, 4.5), .24, stack=3, sides=18)
    room.bucket((6.95, FLOOR, 4.6), .17, .3)
    room.crate((.5, FLOOR, 4.5), (.75, .36, .55), WOOD)

    def potatoes(x, y, z, w, d):
        for k in range(18):
            px, pz = x - w / 2 + .08 + (k % 6) * (w - .16) / 5, z - d / 2 + .08 + (k // 6) * (d - .16) / 2
            room.blob((px + pick.uniform(-.02, .02), y - .03 + pick.uniform(0, .03), pz + pick.uniform(-.02, .02)),
                      (.05 + pick.uniform(0, .015), .038, .04 + pick.uniform(0, .01)), POTATO[k % 3], sides=7, rings=3, lumps=.12)
            if k % 4 == 0:
                room.rod((px, y + .005, pz), (px + .01, y + .04, pz - .01), .004, rgb(0xb7c27a), sides=3)

    potatoes(.5, .4, 4.5, .7, .5)
    room.box((.9, .02, .55), (4.5, FLOOR + .01, 4.55), rgb(0x7a5a34), bevel=.006, skip=("-y",))
    for k in range(8):
        z0 = 4.55 - .21 + k * .053
        room.flat([(4.12, z0), (4.88, z0), (4.88, z0 + .046), (4.12, z0 + .046)], FLOOR + .0205, lit(rgb(0xb08a54), 1 + .07 * (k % 2)))


# A caged bulkhead lamp on the north wall at x, y: a cast back plate, a glass dome the game lights at dusk and a cage of
# iron wires over it.
def lamp(x, y):
    room.tube([(x, y, 0), (x, y, .025), (x, y, .04)], [.1, .1, .085], IRON, sides=12, part="Gloss", flat=UP)
    room.tube([(x, y, .04), (x, y, .09), (x, y, .13), (x, y, .145)], [.075, .072, .05, .015], rgb(0xffffff), sides=14, part="Lamp", flat=UP)
    for k in range(4):
        a = tau * k / 4 + pi / 4
        room.tube([(x + .082 * cos(a), y + .082 * sin(a), .04), (x + .08 * cos(a), y + .078 * sin(a), .1), (x + .04 * cos(a), y + .04 * sin(a), .155),
                   (x, y, .162)], [.005] * 4, IRON, sides=4, part="Gloss", flat=Z if k % 2 else (0, 1, 0))
    room.tube([(x + .082 * cos(a), y + .082 * sin(a), .1) for a in [tau * k / 12 for k in range(13)]], [.005] * 13, IRON, sides=4, part="Gloss",
              flat=Z)
    room.rod((x, y + .1, .01), (x, y + .5, .01), .008, rgb(0x2e2a28))


workbench()
for x in SHELF_XS:
    shelves(x)
room.rod((3.08, 2.62, .16), (4.92, 2.62, .16), .016, rgb(0x8c6b3c))
for x in (3.08, 4.92):
    room.rod((x, 2.62, 0), (x, 2.62, .17), .01, IRON, part="Gloss")
for k, colors in enumerate(HERBS):
    herbs(3.35 + k * .44, 2.61, colors)
tool_wall()
floor_things()
for x in LAMP_XS:
    lamp(x, 2.05)

room.export()
