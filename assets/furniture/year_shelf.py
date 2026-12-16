from math import cos, pi, sin

from kit import BRASS, OAK, Piece, WALNUT, lit, spun

# The shelf for the garden's year books, fixed to the cottage's north wall at z = 0 under the stairs-corner bookshelf,
# the middle of its board at x = 0: a deep oak board with a moulded front edge on two brackets sawn to a cove, a rail
# pinned under its back, and a walnut bookend capped in brass at each end. It stands empty; the game sets one volume
# on it for each finished year (`year_volume.py`), from the left bookend, in the slots
# `frontend/src/yearbook/yearShelf.ts` lists.
shelf = Piece(656)
Y = 1.42
W, D, DROP = 1.0, .25, .2
END = W / 2 - .05

shelf.box((W, .036, D), (0, Y - .018, D / 2), OAK, bevel=.009, shade=(.9, 1.06))
shelf.box((W + .012, .022, .02), (0, Y - .03, D - .002), lit(OAK, .92), bevel=.007)
shelf.box((W - .12, .07, .018), (0, Y - .071, .009), lit(OAK, .9), bevel=.005, skip=("-z",))
cove = [(0, 0), (D - .04, 0), (D - .04, -.024)]
cove += [(D - .04 - (D - .07) * sin(pi / 2 * k / 6), -.024 - (DROP - .05) * (1 - cos(pi / 2 * k / 6))) for k in range(1, 7)]
cove += [(.03, -DROP), (0, -DROP)]
for x in (-.38, .38):
    shelf.slab(cove, .034, (x, Y - .036, 0), OAK, spun(-pi / 2), bevel=.006, shade=(.86, 1.04))
    shelf.nail((x, Y + .001, D * .55), (0, 1, 0), .006, lit(OAK, .55))

for side in (-1, 1):
    x = side * END
    shelf.box((.034, .2, .17), (x + side * .017, Y + .1, D * .5), WALNUT, bevel=.008, shade=(.85, 1.08))
    shelf.box((.05, .014, .19), (x + side * .015, Y + .207, D * .5), BRASS, bevel=.004, part="Gloss")
    shelf.box((.09, .01, .17), (x - side * .025, Y + .005, D * .5), lit(WALNUT, .9), bevel=.003)

shelf.export()
