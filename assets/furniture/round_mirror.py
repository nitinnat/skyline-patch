from math import atan2, cos, sin, tau

from mathutils import Vector

from kit import BRASS, HONEY, Piece, WALNUT, lit, mix, rgb, spun

# A round mirror hanging flat on the wall at z = 0 by a leather strap from a turned walnut peg: a honey oak frame
# turned with a bead at its rim and a cove inside it, a gilt slip, and bevelled glass that holds a soft streak of
# daylight and the warm floor low in it.
mirror = Piece(447_1)
Y = 1.66
R = .31
GLASS, LIGHT, WARM = rgb(0xc3d2d6), rgb(0xf0f6f5), rgb(0xb89a78)
LEATHER = rgb(0x7a5238)
at = Vector((0, Y, 0))

mirror.roundel([(R - .014, 0, lit(HONEY, .8)), (R, .012, HONEY), (R, .03, lit(HONEY, 1.04)), (R - .012, .046, lit(HONEY, 1.1)),
                (R - .028, .048, HONEY), (R - .04, .036, lit(HONEY, .86)), (R - .05, .04, lit(HONEY, 1.06)), (R - .058, .028, lit(HONEY, .84))],
               at, sides=40, cap=False)
mirror.roundel([(R - .056, .028, BRASS), (R - .062, .035, lit(BRASS, 1.2)), (R - .07, .028, lit(BRASS, .9))], at, sides=40, part="Gloss", cap=False)


# The glass's colour at u, v, each from -1 to 1 across and up it.
def glass(u, v):
    streak = max(0, 1 - abs(u + v - .3) / .2) + .6 * max(0, 1 - abs(u + v + .32) / .07)
    color = mix(GLASS, WARM, .34 * min(1, max(0, (-v - .15) / .6)))
    return lit(mix(color, LIGHT, min(1, .6 * streak)), 1 - .12 * (u * u + v * v) ** 2)


SIDES, RINGS, PANE = 36, 10, R - .068
points, colors = [at + Vector((0, 0, .03))], [glass(0, 0)]
for k in range(1, RINGS + 1):
    share = k / (RINGS - 1) if k < RINGS else 1.045
    for i in range(SIDES):
        u, v = share * cos(tau * i / SIDES), share * sin(tau * i / SIDES)
        points.append(at + Vector((u * PANE, v * PANE, .03 if k < RINGS else .026)))
        colors.append(glass(u, v) if k < RINGS else lit(LIGHT, .96))
faces = [(0, 1 + i, 1 + (i + 1) % SIDES) for i in range(SIDES)]
faces += [(1 + (k - 1) * SIDES + i, 1 + k * SIDES + i, 1 + k * SIDES + (i + 1) % SIDES, 1 + (k - 1) * SIDES + (i + 1) % SIDES)
          for k in range(1, RINGS) for i in range(SIDES)]
mirror.surface(points, faces, colors, "Gloss", smooth=True, weather=False)

peg = at + Vector((0, R + .2, 0))
for side in (-1, 1):
    foot = at + Vector((side * R * .56, R * .8, .02))
    run = peg + Vector((0, 0, .02)) - foot
    mirror.box((.03, run.length, .006), foot + run / 2, LEATHER, spun(atan2(-run.x, run.y), "Z"), bevel=.002, spread=.03)
    mirror.roundel([(.009, .023, BRASS), (.008, .027, lit(BRASS, 1.2)), (.004, .029, BRASS)], foot + run * .09 - Vector((0, 0, .02)), sides=8,
                   part="Gloss")
mirror.roundel([(.016, 0, lit(WALNUT, .85)), (.014, .03, WALNUT), (.024, .038, lit(WALNUT, 1.1)), (.027, .05, WALNUT), (.02, .06, lit(WALNUT, 1.15)),
                (.008, .064, WALNUT)], peg, sides=12)

mirror.export()
