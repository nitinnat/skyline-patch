from kit import CLAY, DARK, FLOOR, IRON, OAK, Piece, lit, rgb

# A tall oak bookcase two tiles long against the wall: a recessed plinth, beaded sides, a stepped cornice, a back of
# darker tongue-and-groove boards and four shelves of books, with a trailing pothos in a clay pot, a stoneware jar and
# an iron bookend among them.
case = Piece(408_9)
BACK, DEEP = -.48, .36
FRONT = BACK + DEEP
W, H = 1.8, 1.98
SHELVES = [.14, .6, 1.06, 1.52]
z = BACK + DEEP / 2

case.box((W - .1, .09, DEEP - .04), (0, FLOOR + .045, z - .01), lit(OAK, .8), bevel=.008)
for side in (-1, 1):
    case.box((.045, H - FLOOR, DEEP), (side * (W / 2 - .0225), (H + FLOOR) / 2, z), OAK, bevel=.01, shade=(.9, 1.04))
    case.rod((side * (W / 2 - .0225), FLOOR + .1, FRONT + .002), (side * (W / 2 - .0225), H - .04, FRONT + .002), .009, lit(OAK, 1.06))
for k, (w, y, d, h) in enumerate(((W + .02, H - .01, DEEP + .02, .03), (W + .06, H + .02, DEEP + .04, .03), (W + .1, H + .05, DEEP + .06, .035))):
    case.box((w, h, d), (0, y, BACK + d / 2), lit(OAK, .94 + .06 * k), bevel=.008 + .004 * k)
boards = 12
for k in range(boards):
    x0 = -W / 2 + .045 + k * (W - .09) / boards
    case.box(((W - .09) / boards - .004, H - FLOOR - .1, .018), (x0 + (W - .09) / boards / 2, (H + FLOOR) / 2 + .02, BACK + .009),
             lit(DARK, 1.15 + .08 * ((k * 7) % 3 - 1)), bevel=.003, spread=.03, skip=("-z",))
for y in SHELVES[1:]:
    case.box((W - .09, .03, DEEP - .03), (0, y, z), OAK, bevel=.006)
    case.box((W - .09, .045, .02), (0, y - .007, FRONT - .01), lit(OAK, 1.04), bevel=.006)
case.box((W - .09, .03, DEEP - .03), (0, SHELVES[0], z), OAK, bevel=.006)

front = FRONT - .03
for k, y in enumerate(SHELVES):
    base = y + .015
    room = (SHELVES[k + 1] if k + 1 < len(SHELVES) else H - .04) - base - .03
    if k == 1:
        stop = case.books(-.84, .18, base, front, room, deep=.24)
        case.box((.03, .17, .14), (stop + .03, base + .085, front - .12), IRON, bevel=.006, part="Gloss")
        case.clay_pot((.5, base, front - .14), .085, .12, CLAY)
        case.pothos((.5, base + .108, front - .14), .26, "growing", seed=91, turn=1.2)
    elif k == 2:
        jar = rgb(0x9fb3a3)
        case.lathe([(.06, base, lit(jar, .85)), (.075, base + .06, jar), (.07, base + .16, lit(jar, 1.08)), (.04, base + .2, jar),
                    (.042, base + .22, lit(jar, 1.1)), (.035, base + .222, lit(jar, .6))], (-.62, 0, front - .13), sides=14, part="Gloss")
        case.books(-.5, .84, base, front, room, deep=.24)
    else:
        case.books(-.84, .84, base, front, room, deep=.24)

case.export()
