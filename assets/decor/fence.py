from kit import Piece, lit, rgb, turned

# A picket section one tile long. Its posts stand flush with the tile's ends, so sections laid end to end share a
# doubled post at every joint and a run always ends on a post.
PAINT = rgb(0xf0e9dc)
GREY = rgb(0xb9b2a4)
POST, TOP = .09, .74
RAILS = (.2, .54)

fence = Piece(301)
pick = fence.random

for side in (-1, 1):
    x = side * (.5 - POST / 2)
    fence.box((POST, TOP, POST), (x, TOP / 2, 0), PAINT, bevel=.012, skip=("-y",), shade=(.72, 1.02))
    fence.lathe([(.0636, TOP, lit(PAINT, .9)), (.0636, TOP + .014, PAINT), (.006, TOP + .06, lit(PAINT, 1.08))], (x, 0, 0), sides=4,
                smooth=False)

span = 1 - 2 * POST
for y in RAILS:
    fence.board((span + .01, .062, .034), (0, y, -.03), lit(PAINT, .93), bevel=.01, wobble=.006)

for k in range(5):
    x = (k - 2) * span / 5.15 + pick.uniform(-.006, .006)
    w, h = .078, .7 + pick.uniform(-.02, .012)
    outline = [(-w / 2, .035), (w / 2, .035), (w / 2, h - .055), (0, h), (-w / 2, h - .055)]
    color = lit(PAINT, pick.uniform(.94, 1.03))
    fence.slab(outline, .022, (x, 0, 0), color, turned("Z", pick.uniform(-.018, .018)), bevel=.007, shade=(.66, 1.04))
    for y in RAILS:
        for dx in (-.018, .018):
            fence.nail((x + dx, y + .005, .012), (0, 0, 1), .0075, GREY)

fence.export()
