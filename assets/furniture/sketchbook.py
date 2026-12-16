from math import cos, sin, tau

from mathutils import Matrix, Vector

from kit import BRASS, IRON, Piece, lit, rgb, spun

# His field sketchbook lying open on the folded throw on the cottage's window seat, beside the almanac, where the throw
# tops out at THROW. Kraft boards under cream pages, bound by a wire spiral down the middle, the right page drawn with a
# robin in pencil standing on a line of ground, the left with a butterfly and a few lines of notes. A green drawing
# pencil lies across the foot of the right page, a pale eraser by its fore-edge. The frame is the larder's:
# the middle of the tile at the origin, the wall at z = -.5.
book = Piece(705)
THROW = .725
MIDDLE = -.2
PAGE_W, PAGE_D = .148, .205
BOARD, BLOCK = .004, .01
KRAFT = rgb(0xa9835a)
PAGE = rgb(0xf4eee0)
LEAD = rgb(0x5a5650)
GREEN = rgb(0x3f5a48)

turn = spun(-.12)
place = Matrix.Translation(Vector((0, THROW, MIDDLE))) @ turn.to_4x4()
TOP = BOARD + BLOCK


def at(x, y, z):
    return place @ Vector((x, y, z))


for side in (-1, 1):
    book.box((PAGE_W + .006, BOARD, PAGE_D + .008), at(side * (PAGE_W / 2 + .009), BOARD / 2, 0), KRAFT, turn, bevel=.0015,
             shade=(.8, 1))
    book.box((PAGE_W, BLOCK, PAGE_D), at(side * (PAGE_W / 2 + .011), BOARD + BLOCK / 2, 0), PAGE, turn, bevel=.0012,
             shade=(.78, 1.04), spread=.02)

for k in range(13):
    z = -PAGE_D / 2 + .012 + k * (PAGE_D - .024) / 12
    ring = [at(.011 * cos(a), TOP - .003 + .011 * sin(a), z) for a in (tau * i / 9 for i in range(10))]
    book.tube(ring, [.0013] * len(ring), lit(IRON, 1.5), sides=4, flat=turn @ Vector((0, 0, 1)), part="Gloss")


# A pencil line over a page, through points given across and up the drawing from `origin`, up being towards the wall.
def stroke(origin, points, width=.0011, tone=1.):
    path = [at(origin[0] + u, TOP + .0006, origin[1] - v) for u, v in points]
    book.tube(path, [width] * len(path), lit(LEAD, tone), sides=3, spread=0)


def loop(centre, rx, ry, tilt=0., steps=14, start=0., end=tau):
    cx, cy = centre
    return [(cx + rx * cos(a) * cos(tilt) - ry * sin(a) * sin(tilt), cy + rx * cos(a) * sin(tilt) + ry * sin(a) * cos(tilt))
            for a in (start + (end - start) * i / steps for i in range(steps + 1))]


robin = (PAGE_W / 2 + .011, .012)
stroke(robin, loop((.004, 0), .036, .021, .22, 18, .55, tau - .35))
stroke(robin, loop((-.029, .017), .012, .011, 0, 12, -2.4, 2.9))
stroke(robin, [(-.04, .02), (-.053, .016), (-.04, .012)])
stroke(robin, [(-.032, .021), (-.03, .022)], .0016, .7)
stroke(robin, [(.03, .014), (.062, .028), (.064, .022), (.036, .006)])
stroke(robin, [(.004, .012), (.03, .016), (.036, .008)], .0009, 1.15)
for u in (-.022, -.016, -.01, -.004):
    stroke(robin, [(u, -.004), (u + .006, -.014)], .0008, 1.2)
for u in (-.004, .008):
    stroke(robin, [(u, -.019), (u - .002, -.044), (u - .009, -.047)])
stroke(robin, [(-.05, -.047), (-.01, -.049), (.03, -.046), (.06, -.048)], .0009, 1.25)
for k in range(3):
    book.box((.07 - k * .018, .0008, .0026), at(robin[0] - .02 - k * .006, TOP + .0004, robin[1] + .066 + k * .01), lit(LEAD, 1.3),
             turn, spread=0, skip=("-y",))

notes = (-(PAGE_W / 2 + .011), 0)
for wing, lift in ((-1, .045), (1, .045)):
    stroke(notes, loop((wing * .014, lift + .01), .014, .012, wing * .5, 12))
    stroke(notes, loop((wing * .01, lift - .01), .009, .008, -wing * .4, 10))
stroke(notes, [(0, .062), (0, .03)], .0013, .8)
stroke(notes, [(0, .062), (-.006, .072)], .0008)
stroke(notes, [(0, .062), (.006, .072)], .0008)
for row in range(7):
    z = .005 + row * .013
    u = -.06
    while u < .05:
        span = book.random.uniform(.014, .034)
        if u + span > .06:
            break
        book.box((span, .0008, .0024), at(notes[0] + u + span / 2, TOP + .0004, z), lit(LEAD, 1.3), turn, spread=.1, skip=("-y",))
        u += span + .008

pencil = at(0, TOP + .0045, .086)
along = turn @ Vector((cos(.3), 0, -sin(.3)))
flat = turn @ Vector((0, 1, 0))
end = pencil + .15 * along
book.tube([pencil, end], [.0042, .0042], GREEN, sides=6, flat=flat, part="Gloss")
book.tube([end, end + .018 * along, end + .025 * along], [.0042, .0014, .0004], rgb(0xd8b585), sides=6, flat=flat)
book.tube([end + .02 * along, end + .025 * along], [.001, .0004], LEAD, sides=6, flat=flat)
book.tube([pencil - .008 * along, pencil], [.0044, .0044], lit(BRASS, .9), sides=6, flat=flat, part="Gloss")
book.box((.026, .009, .014), at(PAGE_W + .03, .0045, .07), rgb(0xe8d9c4), spun(-.12 + .5), bevel=.002)

book.export()
