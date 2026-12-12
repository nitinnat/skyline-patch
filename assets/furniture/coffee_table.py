from mathutils import Vector

from kit import BOOKS, BRASS, FLOOR, OAK, Piece, WALNUT, lit, rgb, spun

# A low oak coffee table two tiles long: a planked top between breadboard ends, an apron with a drawer and a brass
# pull, square tapered legs, and a slatted shelf below with a basket and a stack of books. On top, a walnut tray with a
# teapot and two cups, and a book left open.
table = Piece(408_10)
TOP = .46
W, D = 1.32, .64
CHINA = rgb(0xdfe6e3)

for k in range(4):
    table.box((W - .16, .04, D / 4 - .006), (0, TOP - .02, -D / 2 + D / 8 + k * D / 4), lit(OAK, 1 + .05 * ((k * 3) % 4 - 1.5) / 1.5), bevel=.006,
              spread=.03)
for side in (-1, 1):
    table.box((.08, .044, D + .01), (side * (W / 2 - .04), TOP - .02, 0), lit(OAK, .95), bevel=.008, spread=.02)
    for z in (-.2, 0, .2):
        table.nail((side * (W / 2 - .04), TOP + .0025, z), (0, 1, 0), .006, lit(OAK, .55))
table.box((W - .14, .08, D - .1), (0, TOP - .08, 0), lit(OAK, .88), bevel=.006, spread=.02)
table.front(-.2, TOP - .115, .2, TOP - .045, D / 2 - .05, OAK, rail=.02)
table.tube([(-.05, TOP - .08, D / 2 - .01), (-.04, TOP - .08, D / 2 + .012), (.04, TOP - .08, D / 2 + .012), (.05, TOP - .08, D / 2 - .01)],
           [.006] * 4, BRASS, sides=5, part="Gloss", flat=Vector((0, 1, 0)))
for x in (-W / 2 + .07, W / 2 - .07):
    for z in (-D / 2 + .07, D / 2 - .07):
        table.lathe([(.024, FLOOR - .01, OAK), (.024, FLOOR + .02, lit(OAK, .9)), (.03, TOP - .14, OAK), (.031, TOP - .04, lit(OAK, 1.05))],
                    (x, 0, z), sides=4)
for z in (-D / 2 + .07, D / 2 - .07):
    table.box((W - .2, .03, .03), (0, .15, z), lit(OAK, .92), bevel=.006)
for k in range(6):
    table.box((W - .2, .018, .062), (0, .172, -.19 + k * .076), lit(OAK, .96 + .04 * (k % 2)), bevel=.004, spread=.04)

basket = rgb(0xb8966a)
table.lathe([(.12, .18, lit(basket, .8)), (.15, .2, basket), (.16, .3, lit(basket, 1.08)), (.13, .3, lit(basket, .7)), (.13, .19, lit(basket, .6))],
            (-.34, 0, .02), sides=16)
for k in range(5):
    table.band([(.154 + .002 * (k % 2), .205 + k * .02, lit(basket, .86 + .1 * (k % 2))), (.158, .215 + k * .02, lit(basket, .95))], (-.34, 0, .02),
               sides=16)
table.lathe([(.16, .3, lit(basket, .9)), (.168, .31, lit(basket, 1.1)), (.16, .32, basket)], (-.34, 0, .02), sides=16)
for k in range(3):
    table.box((.3 - k * .03, .035, .22 - k * .01), (.32 + .01 * k, .2 + k * .036, -.02), BOOKS[(k * 4) % len(BOOKS)], spun(.08 * (k - 1)), bevel=.004)

tray = Vector((.24, TOP, 0))
table.box((.46, .014, .3), tray + Vector((0, .007, 0)), WALNUT, bevel=.004)
for side in (-1, 1):
    table.box((.46, .04, .014), tray + Vector((0, .027, side * .143)), WALNUT, bevel=.005)
    table.box((.014, .055, .3), tray + Vector((side * .223, .03, 0)), WALNUT, bevel=.005)
    table.box((.012, .02, .07), tray + Vector((side * .223, .045, 0)), lit(WALNUT, .4), skip=("+x", "-x"))
pot = tray + Vector((-.05, .014, 0))
table.lathe([(.045, 0, CHINA), (.07, .03, CHINA), (.08, .065, lit(CHINA, 1.05)), (.07, .1, CHINA), (.04, .118, lit(CHINA, .95)), (.03, .12, CHINA)],
            pot, sides=16, part="Gloss")
table.lathe([(.032, .118, CHINA), (.034, .128, lit(CHINA, 1.05)), (.012, .14, CHINA), (.014, .152, CHINA), (.001, .158, CHINA)], pot, sides=12, part="Gloss")
table.tube([pot + Vector((.07, .04, 0)), pot + Vector((.11, .07, 0)), pot + Vector((.125, .11, 0)), pot + Vector((.14, .12, 0))],
           [.016, .011, .008, .007], CHINA, sides=6, part="Gloss", flat=Vector((0, 0, 1)))
table.tube([pot + Vector((-.07, .1, 0)), pot + Vector((-.12, .1, 0)), pot + Vector((-.125, .05, 0)), pot + Vector((-.075, .03, 0))], [.008] * 4, CHINA,
           sides=5, part="Gloss", flat=Vector((0, 0, 1)))
for dx, dz in ((.12, -.07), (.13, .07)):
    cup = tray + Vector((dx, .014, dz))
    table.lathe([(.022, 0, CHINA), (.03, .01, CHINA), (.036, .045, lit(CHINA, 1.05)), (.032, .046, CHINA), (.03, .03, rgb(0x6b4a2a))], cup, sides=12,
                part="Gloss")
    table.tube([cup + Vector((.034, .035, 0)), cup + Vector((.05, .03, 0)), cup + Vector((.034, .016, 0))], [.005] * 3, CHINA, sides=4, part="Gloss",
               flat=Vector((0, 0, 1)))
book = Vector((-.35, TOP + .012, .04))
for side in (-1, 1):
    turn = spun(-.18) @ spun(side * .06, "Z")
    table.box((.15, .02, .21), book + spun(-.18).to_3x3() @ Vector((side * .078, 0, 0)), BOOKS[0], turn, bevel=.003)
    table.box((.14, .006, .2), book + spun(-.18).to_3x3() @ Vector((side * .074, .012, 0)), rgb(0xf3ecd8), turn, spread=0)

table.export()
