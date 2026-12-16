from mathutils import Vector

from kit import CREAM, DUSK, FLOOR, MUSTARD, Piece, RUST, SAGE, lit, rgb

# A flat-woven wool rug three tiles by two: a charcoal edge round a cream border of small stepped diamonds, a rust band,
# and a cream field with a stepped medallion in its middle, a smaller one towards each end and rows of small diamonds in
# sage, mustard and dusk blue between them; knotted cream fringes at its two short ends. It lies flat and casts no shadow.
rug = Piece(650_5)
W, D = 2.8, 1.8
EDGE = rgb(0x4a4542)
FIELD = rgb(0xe9e0cc)
y = FLOOR + .008


def layer():
    global y
    y += .0008
    return y


def rect(w, d, color, at=(0, 0)):
    x, z = at
    rug.flat([(x - w / 2, z - d / 2), (x + w / 2, z - d / 2), (x + w / 2, z + d / 2), (x - w / 2, z + d / 2)], layer(), lit(color, 1), "Flat")


def diamond(x, z, r, color, height=None):
    h = r if height is None else height
    rug.flat([(x, z - h), (x + r, z), (x, z + h), (x - r, z)], y, color, "Flat")


# A stepped medallion: nested diamonds, each in the next colour, out to radius r at the middle (x, z).
def medallion(x, z, r, colors, height=None):
    h = r if height is None else height
    for k, color in enumerate(colors):
        s = 1 - k / len(colors)
        layer()
        diamond(x, z, r * s, color, h * s)


rug.box((W, .008, D), (0, FLOOR + .004, 0), EDGE, bevel=.003, spread=.02, part="Flat")
rect(W - .08, D - .08, rgb(0xe6dcc6))
layer()
for k in range(int((W - .2) / .1)):
    x = -W / 2 + .14 + k * .1
    for z in (-D / 2 + .1, D / 2 - .1):
        diamond(x, z, .03, (RUST, SAGE, MUSTARD)[k % 3])
for k in range(int((D - .3) / .1)):
    z = -D / 2 + .2 + k * .1
    for x in (-W / 2 + .1, W / 2 - .1):
        diamond(x, z, .03, (DUSK, RUST, SAGE)[k % 3])
rect(W - .36, D - .36, RUST)
rect(W - .42, D - .42, lit(RUST, .82))
rect(W - .46, D - .46, FIELD)
medallion(0, 0, .5, [lit(RUST, .9), CREAM, DUSK, MUSTARD, RUST, CREAM], .4)
for side in (-1, 1):
    medallion(side * .88, 0, .2, [SAGE, CREAM, RUST, MUSTARD], .4)
layer()
for i, x in enumerate((-.66, -.33, 0, .33, .66)):
    for z in (-.53, .53):
        diamond(x, z, .06, (SAGE, MUSTARD, DUSK)[i % 3], .08)
for x in (-.62, .62):
    for z in (-.3, .3):
        diamond(x, z, .045, lit(RUST, .9))

for side in (-1, 1):
    x = side * W / 2
    for k in range(24):
        z = -D / 2 + .06 + k * (D - .12) / 23
        root = Vector((x, FLOOR + .005, z))
        tip = root + Vector((side * (.07 + .01 * (k % 3)), -.004, .008 * ((k * 7) % 3 - 1)))
        rug.tube([root, (root + tip) / 2, tip], [.006, .005, .004], lit(CREAM, .96), sides=4, part="Flat", flat=Vector((0, 0, 1)))
        rug.lathe([(.008, -.006, lit(CREAM, .9)), (.009, .006, CREAM)], root + Vector((side * .01, 0, 0)), sides=5, part="Flat")

rug.export()
