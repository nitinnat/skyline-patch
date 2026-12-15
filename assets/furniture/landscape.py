from math import exp, sin

from mathutils import Vector

from kit import BRASS, CREAM, Piece, WALNUT, lit, mix, rgb

# A framed landscape hanging flat on the wall at z = 0 from a brass pin on a twine cord: a walnut frame mitred at its
# corners with a gilt slip inside it, a linen mount, and the painting itself, a summer evening over fields: a warm
# sky fading to gold at the horizon, a low sun, blue hills far off, green hills nearer, a hedge line and a field of
# ripe wheat in furrows. The painting is laid down in soft strokes of vertex colour and casts no shadow.
frame = Piece(408_3)
Y = 1.72
W, H = .8, .64
RAIL = .065
SKY_TOP, SKY_LOW, GOLD = rgb(0x86aec4), rgb(0xd9e2d8), rgb(0xf3d6a0)
FAR, NEAR, HEDGE, WHEAT, FURROW = rgb(0x8fa6b0), rgb(0x7d9a5a), rgb(0x4f6b3a), rgb(0xd6b45e), rgb(0xb08e44)


def ridge(u, seed, base, height):
    return base + height * (.6 * sin(u * 7 + seed) + .3 * sin(u * 17 + seed * 2) + .1 * sin(u * 41 + seed * 3))


def over(edge, v, soft=.012):
    return min(1, max(0, (edge - v) / soft + .5))


# The painting's colour at u, v, both from 0 to 1 across and up the canvas, each layer blended softly over the last.
def paint(u, v):
    sun = exp(-((u - .68) ** 2 + (v - .66) ** 2 * 1.6) * 260)
    glow = exp(-((u - .68) ** 2 * .6 + (v - .6) ** 2) * 14)
    color = mix(mix(GOLD, SKY_LOW, min(1, max(0, (v - .48) / .18))), SKY_TOP, max(0, (v - .62) / .38))
    color = mix(color, GOLD, glow * .35)
    color = mix(color, rgb(0xfff2cc), min(1, sun * 1.4))
    color = mix(color, mix(FAR, GOLD, .15 * glow), over(ridge(u, 1, .5, .04), v))
    color = mix(color, lit(NEAR, .92 + .12 * sin(u * 23 + v * 31)), over(ridge(u, 4, .4, .05), v))
    color = mix(color, lit(HEDGE, .9 + .15 * sin(u * 57)), over(ridge(u, 2, .31, .012) + .025 * max(0, sin(u * 31)) ** 4, v, .008))
    furrow = sin((u - .5) * 40 / (.3 + v) + v * 6)
    color = mix(color, mix(WHEAT, FURROW, .25 + .25 * furrow + .4 * max(0, 1 - v / .27)), over(ridge(u, 6, .27, .008), v, .008))
    return lit(color, 1 + .03 * sin(u * 97 + v * 61) * sin(u * 43 - v * 89))


# The corner x, y of the frame moved `by` in towards its middle.
def inward(x, y, by):
    return x - by * (1 if x > 0 else -1), y - by * (1 if y > 0 else -1)


for side in range(4):
    hx, hy = W / 2, H / 2
    corners = [(-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)]
    (ax, ay), (bx, by) = corners[side], corners[(side + 1) % 4]
    for k, (rail, depth, color, z, bevel) in enumerate(((RAIL, .045, WALNUT, .023, .01), (RAIL - .045, .012, BRASS, .044, .003))):
        outer = 0 if k == 0 else .045
        a, b = inward(ax, ay, outer), inward(bx, by, outer)
        c, d = inward(bx, by, outer + rail), inward(ax, ay, outer + rail)
        frame.slab([a, b, c, d], depth, (0, Y, z), color, bevel=bevel, part="Gloss" if k else "Body")
    a, b = inward(ax, ay, RAIL * .45), inward(bx, by, RAIL * .45)
    frame.tube([Vector((a[0], Y + a[1], .047)), Vector((b[0], Y + b[1], .047))], [.004, .004], lit(WALNUT, .75), sides=4, flat=Vector((0, 0, 1)))
frame.box((W - 2 * RAIL + .01, H - 2 * RAIL + .01, .02), (0, Y, .016), CREAM, bevel=.003, shade=(.95, 1.02))

cols, rows = 64, 46
cw, ch = W - 2 * RAIL - .1, H - 2 * RAIL - .1
points = [Vector((-cw / 2 + cw * c / cols, Y - ch / 2 + ch * r / rows, .0275)) for r in range(rows + 1) for c in range(cols + 1)]
colors = [paint(c / cols, r / rows) for r in range(rows + 1) for c in range(cols + 1)]
faces = [(r * (cols + 1) + c, r * (cols + 1) + c + 1, (r + 1) * (cols + 1) + c + 1, (r + 1) * (cols + 1) + c) for r in range(rows) for c in range(cols)]
frame.surface(points, faces, colors, "Flat")

pin = Vector((0, Y + H / 2 + .16, .01))
frame.tube([pin - Vector((0, 0, .01)), pin + Vector((0, 0, .01))], [.004, .004], BRASS, sides=6, part="Gloss", flat=Vector((0, 1, 0)))
frame.disc(pin + Vector((0, 0, .011)), (0, 0, 1), .01, lit(BRASS, 1.15), sides=8, part="Gloss")
for side in (-1, 1):
    frame.tube([pin + Vector((0, .002, .004)), Vector((side * (W / 2 - .12), Y + H / 2 - .02, .008))], [.0025, .0025], rgb(0x9c8a6a), sides=4,
               flat=Vector((0, 0, 1)))

frame.export()
