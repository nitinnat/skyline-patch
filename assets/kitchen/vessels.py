from math import cos, pi, sin, tau

from mathutils import Vector

from kit import BRASS, CREAM, Piece, RUST, WALNUT, lit, mix, plants, rgb, species
from decor_kit import zup

# What the larder's batches are kept in, each standing on the shelf at the origin, or for a bunch hung from a hook
# there: a jar, a bottle, a crock and a drying bunch, each under a node named for it. A vessel's `Fill` is what is in it,
# drawn in greys the game tints with the colour of what was picked; its `Body` is matte and its `Gloss` glazed. Each is
# made at hand size and grown by `size` to read on a shelf across the room, within the 0.4 between shelves.
vessels = Piece(581_2)
FILL = (.93, .93, .93)
GLASS = rgb(0xdfe9e2)
TWINE = rgb(0xc8ad7f)
GINGHAM = (rgb(0xb5524a), rgb(0xf1e7d6))
STONEWARE, GLAZE = rgb(0xd9c7a4), rgb(0x8a5a3c)


def fill(rings, sides=16):
    vessels.lathe([(r, y, lit(FILL, k)) for r, y, k in rings], (0, 0, 0), sides=sides, part="Fill")


# A square of gingham tied over a lid `radius` across at `y`: a dome over it, its corners falling in soft points below
# a band of twine.
def cloth_cap(radius, y, sides=16):
    rings = []
    for k in range(5):
        t = k / 4
        rings.append((radius * 1.08 * cos(t * pi / 2) + .002, y + .012 * sin(t * pi / 2), lit(GINGHAM[k % 2], .9 + .1 * t)))
    vessels.lathe(rings, (0, 0, 0), sides=sides)
    skirt = []
    for i in range(sides * 2):
        a = tau * i / (sides * 2)
        point = .5 + .5 * cos(4 * a)
        for drop, r in ((0, radius * 1.08 + .002), (.01 + .012 * point, radius * 1.1 + .004 * point)):
            skirt.append(Vector((r * cos(a), y - drop, r * sin(a))))
    faces = [(2 * i, 2 * ((i + 1) % (sides * 2)), 2 * ((i + 1) % (sides * 2)) + 1, 2 * i + 1) for i in range(sides * 2)]
    colors = [lit(GINGHAM[(i // 2 // 3) % 2], .82 + .1 * (i % 2 == 0)) for i in range(len(skirt))]
    vessels.surface(skirt, faces, colors, smooth=True)
    vessels.surface(skirt, [f[::-1] for f in faces], [lit(c, .7) for c in colors], smooth=True)
    vessels.band([(radius * 1.1 + .003, y - .016, TWINE), (radius * 1.1 + .003, y - .01, lit(TWINE, 1.1))], (0, 0, 0), sides=sides)


# A paper label wrapped round a vessel `radius` across, from y0 to y1, on its front.
def label(radius, y0, y1, arc=1.3, cols=6):
    points, colors = [], []
    for c in range(cols + 1):
        a = pi / 2 - arc / 2 + arc * c / cols
        for y in (y0, y1):
            points.append(Vector((radius * cos(a), y, radius * sin(a))))
            colors.append(lit(CREAM, .92 + .08 * sin(a)))
    faces = [(2 * c, 2 * c + 1, 2 * c + 3, 2 * c + 2) for c in range(cols)]
    vessels.surface(points, faces, colors, smooth=True, weather=False)
    for y in (y0 + .008, y1 - .008):
        vessels.band([(radius + .0008, y - .0015, RUST), (radius + .0008, y + .0015, RUST)], (0, 0, 0), sides=cols * 3, phase=0)


def size(k):
    vessels.warp = lambda p: p * k


# The jar: a squat glass jar filled to the shoulder, a brass screw band under a gingham cap tied with twine.
vessels.layer = "Jar"
size(1.5)
R, TALL = .056, .17
vessels.lathe([(R * .86, 0, lit(GLASS, .8)), (R, .006, GLASS), (R * 1.01, .018, lit(GLASS, 1.06))], (0, 0, 0), sides=16, part="Gloss")
fill([(R * 1.01, .018, .72), (R * 1.02, .07, .92), (R * 1.01, TALL * .78, 1.04), (R * .94, TALL * .84, .9), (R * .6, TALL * .86, .7)])
vessels.lathe([(R * .94, TALL * .84, lit(GLASS, .9)), (R * .98, TALL * .8, GLASS), (R * .96, TALL * .86, lit(GLASS, 1.1)), (R * .8, TALL * .93, GLASS),
               (R * .8, TALL * .95, lit(GLASS, .8)), (R * .82, TALL * .96, BRASS), (R * .84, TALL, lit(BRASS, 1.15)), (R * .5, TALL + .002, BRASS)],
              (0, 0, 0), sides=16, part="Gloss")
cloth_cap(R * .84, TALL + .002)
label(R * 1.025, .05, .1)

# The bottle: a tall glass bottle filled up its neck, stopped with a cork and a twine tie.
vessels.layer = "Bottle"
size(1.3)
R, TALL = .036, .26
vessels.lathe([(R * .84, 0, lit(GLASS, .8)), (R, .006, GLASS), (R * 1.01, .016, lit(GLASS, 1.06))], (0, 0, 0), sides=14, part="Gloss")
fill([(R * 1.01, .016, .75), (R * 1.02, .1, .95), (R * 1.01, .16, 1.04), (R * .62, .2, .92), (R * .36, .222, .86), (R * .2, .224, .6)], sides=14)
vessels.lathe([(R * .99, .16, GLASS), (R * .6, .2, lit(GLASS, 1.08)), (R * .38, .222, GLASS), (R * .38, .238, lit(GLASS, 1.1)), (R * .44, .242, GLASS),
               (R * .3, .244, lit(GLASS, .8))], (0, 0, 0), sides=14, part="Gloss")
vessels.lathe([(R * .3, .236, lit(rgb(0xb98d5f), .8)), (R * .34, .246, rgb(0xb98d5f)), (R * .36, TALL, lit(rgb(0xc9a06e), 1.08)),
               (R * .2, TALL + .003, rgb(0xb98d5f))], (0, 0, 0), sides=10)
vessels.band([(R * .4, .228, TWINE), (R * .4, .234, lit(TWINE, 1.1))], (0, 0, 0), sides=10)
vessels.tube([(R * .3, .23, R * .3), (R * .6, .2, R * .5), (R * .7, .17, R * .6)], [.0025] * 3, TWINE, sides=4)
label(R * 1.025, .06, .12, arc=1.5)

# The crock: a salt-glazed stoneware crock, dark-dipped at its shoulder, a band of glaze round its belly in the colour
# of what ferments in it, and a turned wooden lid with a knob.
vessels.layer = "Crock"
size(1.4)
R, TALL = .075, .2
vessels.lathe([(R * .82, 0, lit(STONEWARE, .78)), (R * .92, .01, STONEWARE), (R, .06, lit(STONEWARE, 1.04))], (0, 0, 0), sides=18, part="Gloss")
fill([(R, .06, .9), (R * 1.02, .085, 1.04), (R * 1.02, .115, 1.02), (R * 1.01, .135, .88)], sides=18)
vessels.lathe([(R * 1.01, .135, STONEWARE), (R * .98, .15, lit(STONEWARE, 1.05)), (R * .92, .162, mix(STONEWARE, GLAZE, .6)), (R * .86, .175, GLAZE),
               (R * .88, .182, lit(GLAZE, 1.1)), (R * .84, .186, lit(GLAZE, .7))], (0, 0, 0), sides=18, part="Gloss")
vessels.lathe([(R * .85, .184, lit(WALNUT, .85)), (R * .87, .19, lit(WALNUT, 1.1)), (R * .55, TALL, WALNUT), (.012, TALL + .004, lit(WALNUT, .9)),
               (.016, TALL + .02, lit(WALNUT, 1.2)), (.004, TALL + .026, WALNUT)], (0, 0, 0), sides=14)
for y in (.083, .117):
    vessels.band([(R * 1.025, y - .002, lit(STONEWARE, .9)), (R * 1.025, y + .002, lit(STONEWARE, .9))], (0, 0, 0), sides=18, part="Gloss")

# A leaf of the bunch from `at` along `forward`, `length` long, seen from both sides.
def dried_leaf(at, forward, length):
    plant = plants.Plant()
    sculptor = species.Sculptor(plant, vessels.random.randrange(1 << 30))
    sculptor.leaf(zup(at), zup(forward), length, species.PEPPER, species.leaf_paint(sculptor, lit(FILL, .62), FILL), width=1.4, spokes=6, rings=2, droop=.3)
    points = [Vector((v.x, v.z, -v.y)) for v in plant.vertices]
    for faces in (plant.faces, [face[::-1] for face in plant.faces]):
        vessels.surface(points, faces, plant.pigments, "Fill", smooth=True, weather=False)


# The bunch: a bundle of stems hung head down from a twine loop on the hook, bound near their cut ends, their leaves
# drying in loose tiers down them, each fallen outwards and down as a hung stem's leaves do.
vessels.layer = "Bunch"
size(1.3)
vessels.tube([(-.008, -.002, 0), (0, .006, 0), (.008, -.002, 0), (.004, -.03, 0), (-.004, -.03, 0), (-.008, -.002, 0)], [.002] * 6, TWINE, sides=4)
vessels.band([(.011, -.045, TWINE), (.012, -.035, lit(TWINE, 1.1)), (.011, -.025, TWINE)], (0, 0, 0), sides=8)
for k in range(7):
    a = tau * k / 7 + .3
    out = Vector((cos(a), 0, sin(a)))
    tip = Vector((0, -.18 - .025 * (k % 3), 0)) + out * .045
    stem = [Vector((0, -.018, 0)) + out * .004, Vector((0, -.03, 0)) + out * .006, (Vector((0, -.03, 0)) + tip) / 2 + out * .006, tip]
    vessels.tube(stem, [.0022] * 4, mix(rgb(0x7f8a52), TWINE, .3), sides=4)
    for n in range(6):
        t = .25 + .75 * n / 5
        at = stem[2].lerp(tip, (t - .5) * 2) if t > .5 else stem[1].lerp(stem[2], t * 2)
        turn = a + (.9 if n % 2 else -.9)
        leaf = Vector((cos(turn), 0, sin(turn))) * .8 + Vector((0, -.6, 0))
        dried_leaf(at, leaf.normalized(), .07 - .006 * n)

vessels.export()
