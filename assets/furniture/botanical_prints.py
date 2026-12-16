from math import cos, pi, sin, tau

from mathutils import Vector

from kit import BRASS, MUSTARD, OAK, Piece, lit, rgb, spun

# Three botanical prints hanging flat on the wall at z = 0, the middle one a little higher: slim oak frames round cream
# mounts on aged paper, each with a pressed specimen inked in greens and a small label beneath it: a fern frond, a fig
# leaf with its veins, and a wild rose in flower. The paper and its pressings cast no shadow.
prints = Piece(650_4)
Y = 1.75
W, H = .28, .38
PAPER = rgb(0xf1e6cc)
MOUNT = rgb(0xf7f1e2)
FERN, LEAF, VEIN, STEM = rgb(0x6f8f4f), rgb(0x4f7a4a), rgb(0x8fb07a), rgb(0x5b7a3c)
PETAL, HEART = rgb(0xd9897a), MUSTARD
INK = rgb(0x6b5a48)


# A leaf's outline `long` from its base at the origin along +y and `wide` at its widest, with a pointed tip.
def blade(long, wide, steps=10, round=1.):
    side = [(wide / 2 * sin(pi * t) ** round * (1 - .25 * t), long * t) for t in (k / steps for k in range(steps + 1))]
    return side + [(-x, y) for x, y in side[-2:0:-1]]


def press(outline, at, turn, color, lift=.0):
    at = Vector(at)
    spin = spun(turn, "Z")
    prints.slab(outline, .0015, at + Vector((0, 0, lift)), color, spin, shade=(.9, 1.06), spread=.05, part="Flat")


def frame(x, y):
    for side in range(4):
        hx, hy = W / 2, H / 2
        corners = [(-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)]
        (ax, ay), (bx, by) = corners[side], corners[(side + 1) % 4]
        rail = .024
        inward = (lambda px, py, by_: (px - by_ * (1 if px > 0 else -1), py - by_ * (1 if py > 0 else -1)))
        prints.slab([(ax, ay), (bx, by), inward(bx, by, rail), inward(ax, ay, rail)], .03, (x, y, .015), lit(OAK, .95), bevel=.005)
    prints.box((W - .03, H - .03, .008), (x, y, .008), MOUNT, spread=.01, part="Flat")
    prints.box((W - .1, H - .12, .002), (x, y + .02, .0125), PAPER, spread=.03, part="Flat", skip=("-z",))
    prints.box((.08, .012, .001), (x, y - H / 2 + .045, .0125), INK, spread=0, part="Flat", skip=("-z",))
    prints.nail((x, y + H / 2 + .05, .004), (0, 0, 1), .007, BRASS)
    for sx in (-1, 1):
        prints.tube([(x, y + H / 2 + .05, .006), (x + sx * (W / 2 - .05), y + H / 2 - .02, .006)], [.0018, .0018], rgb(0x9c8a6a), sides=4,
                    flat=Vector((0, 0, 1)))


Z = .014
left, middle, right = (-.3, Y), (0, Y + .06), (.3, Y)
for x, y in (left, middle, right):
    frame(x, y)

x, y = left
stem = [Vector((x + .012 * sin(t * 2), y - .1 + .23 * t, Z)) for t in (k / 8 for k in range(9))]
prints.tube(stem, [.0025] * 9, STEM, sides=4, flat=Vector((0, 0, 1)))
for k in range(9):
    t = .08 + k * .1
    base = Vector((x + .012 * sin(t * 2), y - .1 + .23 * t, Z))
    size = .075 * (1 - t * .75)
    for side in (-1, 1):
        press(blade(size, size * .32, steps=6), base, side * (1.2 - t * .4), lit(FERN, .95 + .08 * (k % 2)), .0005)

x, y = middle
for side in (-1, 1):
    press(blade(.12, .07, steps=10, round=.8), (x + side * .01, y - .04, Z), side * -.9, lit(LEAF, .9))
press(blade(.2, .13, steps=16, round=.8), (x, y - .07, Z), 0, LEAF, .001)
prints.tube([(x, y - .1, Z + .003), (x, y + .12, Z + .003)], [.002, .0012], VEIN, sides=4, flat=Vector((0, 0, 1)))
for k in range(5):
    t = .15 + k * .15
    for side in (-1, 1):
        a = Vector((x, y - .07 + .19 * t, Z + .003))
        prints.tube([a, a + Vector((side * .05 * (1 - t * .6), .03, 0))], [.0012, .0008], VEIN, sides=4, flat=Vector((0, 0, 1)))

x, y = right
prints.tube([Vector((x - .01, y - .13, Z)), Vector((x, y - .02, Z)), Vector((x + .006, y + .06, Z))], [.0025] * 3, STEM, sides=4,
            flat=Vector((0, 0, 1)))
for side, h in ((-1, -.07), (1, -.03)):
    press(blade(.05, .026, steps=6), (x, y + h, Z), side * -1, FERN, .0005)
flower = Vector((x + .006, y + .07, Z))
for k in range(5):
    a = tau * k / 5
    petal = [(.038 * (1 - .15 * t * t) * cos(t), .038 * (1 - .15 * t * t) * sin(t)) for t in (u * .2 - .7 for u in range(8))]
    press([(0, 0)] + petal, flower, a, lit(PETAL, .95 + .06 * (k % 2)), .0005 + .0003 * k)
prints.disc(flower + Vector((0, 0, .003)), (0, 0, 1), .011, HEART, sides=10, part="Flat")
for k in range(10):
    a = tau * k / 10
    prints.disc(flower + Vector((cos(a) * .016, sin(a) * .016, .003)), (0, 0, 1), .002, lit(HEART, .7), sides=5, part="Flat")
bud = Vector((x - .045, y + .02, Z))
press(blade(.035, .02, steps=6), bud, .5, lit(PETAL, .85), .0006)

prints.export()
