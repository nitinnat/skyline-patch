from mathutils import Vector

from kit import BRASS, CREAM, HONEY, OAK, Piece, lit, rgb

# A pressed-flower frame hanging flat on the wall at z = 0 from a brass pin on a twine cord: a light oak moulding
# mitred at its corners with a pale bead inside it, and a deep rag-paper mount with a bevelled window. The pressings
# themselves are laid on the window by the game, from the flowers he chose, as `workshop/framePictures.ts` draws them:
# the window is W - 2 * (RAIL + MARGIN) across and H - 2 * (RAIL + MARGIN) high, centred at Y, its face at z = FACE.
frame = Piece(714)
Y = 1.6
W, H = .46, .58
RAIL = .05
MARGIN = .045
FACE = .0265
RAG = rgb(0xf1e8d6)


# The corner x, y of the frame moved `by` in towards its middle.
def inward(x, y, by):
    return x - by * (1 if x > 0 else -1), y - by * (1 if y > 0 else -1)


hx, hy = W / 2, H / 2
corners = [(-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)]
for side in range(4):
    (ax, ay), (bx, by) = corners[side], corners[(side + 1) % 4]
    for outer, rail, depth, color, z, bevel, part in ((0, RAIL, .038, lit(OAK, 1.12), .019, .009, "Body"),
                                                       (RAIL - .012, .012, .01, lit(HONEY, 1.18), .036, .003, "Gloss")):
        a, b = inward(ax, ay, outer), inward(bx, by, outer)
        c, d = inward(bx, by, outer + rail), inward(ax, ay, outer + rail)
        frame.slab([a, b, c, d], depth, (0, Y, z), color, bevel=bevel, part=part)
    a, b = inward(ax, ay, RAIL * .5), inward(bx, by, RAIL * .5)
    frame.tube([Vector((a[0], Y + a[1], .039)), Vector((b[0], Y + b[1], .039))], [.003, .003], lit(OAK, .8), sides=4,
               flat=Vector((0, 0, 1)))

# The mount, and its window's bevel sloping in from the mount's face to the backing it lies on.
frame.box((W - 2 * RAIL + .01, H - 2 * RAIL + .01, .016), (0, Y, .014), RAG, bevel=.002, shade=(.96, 1.02))
for side in range(4):
    (ax, ay), (bx, by) = corners[side], corners[(side + 1) % 4]
    a, b = inward(ax, ay, RAIL + MARGIN - .008), inward(bx, by, RAIL + MARGIN - .008)
    c, d = inward(bx, by, RAIL + MARGIN), inward(ax, ay, RAIL + MARGIN)
    frame.slab([a, b, c, d], .004, (0, Y, .0235), lit(CREAM, 1.04), part="Flat")
frame.box((W - 2 * (RAIL + MARGIN), H - 2 * (RAIL + MARGIN), .002), (0, Y, FACE - .001), lit(RAG, .97), part="Flat")

pin = Vector((0, Y + H / 2 + .13, .01))
frame.tube([pin - Vector((0, 0, .01)), pin + Vector((0, 0, .01))], [.004, .004], BRASS, sides=6, part="Gloss", flat=Vector((0, 1, 0)))
frame.disc(pin + Vector((0, 0, .011)), (0, 0, 1), .009, lit(BRASS, 1.15), sides=8, part="Gloss")
for side in (-1, 1):
    frame.tube([pin + Vector((0, .002, .004)), Vector((side * (W / 2 - .09), Y + H / 2 - .02, .008))], [.0025, .0025], rgb(0x9c8a6a),
               sides=4, flat=Vector((0, 0, 1)))

frame.export()
