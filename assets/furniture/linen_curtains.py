from math import cos, pi, sin, tau

from mathutils import Vector

from kit import BRASS, LINEN, Piece, SAGE, lit

# Linen curtains for a window of any width, their backs on the wall at z = 0: a pair of drapes hung by rings from a
# brass pole, each gathered back to the window's side by a sage tie at sill height and falling in soft folds to just
# above the floor. Each drape, with the pole's end beyond it, is drawn about its own edge of the window, at x = 0, under
# `Left` or `Right`, for the game to stand at the window's edges; the pole between the edges is a length of one under
# `Rail`, for the game to stretch to the window's width.
curtains = Piece(408_8)
POLE, TIE, FOOT = 2.66, 1.18, .1
Z = .1
TIE_T = (POLE - .04 - TIE) / (POLE - .04 - FOOT)
OVER = .4


def ease(t):
    return (1 - cos(pi * t)) / 2


# Where a drape's cloth spans at share t of the way down: wide across the window's edge under the pole, pulled in to
# the tie, then flaring to the foot.
def across(t):
    top, tie, foot = (-.33, .13), (-.24, -.1), (-.36, .03)
    if t < TIE_T:
        k = ease(t / TIE_T)
        return tuple(a + (b - a) * k for a, b in zip(top, tie))
    k = ease((t - TIE_T) / (1 - TIE_T)) ** .7
    return tuple(a + (b - a) * k for a, b in zip(tie, foot))


def depth(t):
    return .05 + .07 * ease(min(1, abs(t - TIE_T) / .5)) - .035 * max(0, 1 - abs(t - TIE_T) / .08)


for layer, side in (("Left", 1), ("Right", -1)):
    curtains.layer = layer
    mirrored = (lambda t: tuple(sorted(-x for x in across(t)))) if side < 0 else across
    curtains.drape(mirrored, POLE - .04, FOOT, Z, 5, depth, LINEN, rows=26)
    for k in range(6):
        x = -side * (.33 - k * .092)
        curtains.tube([Vector((x + .025 * cos(a), POLE + .025 * sin(a), Z + .03)) for a in (tau * i / 8 for i in range(10))],
                      [.004] * 10, BRASS, sides=4, part="Gloss", flat=Vector((0, 0, 1)))
    lo, hi = sorted(-side * x for x in (.24, .1))
    centre = Vector(((lo + hi) / 2, TIE, Z + .06))
    ring = [centre + Vector((((hi - lo) / 2 + .025) * cos(a), .015 * sin(2 * a), .07 * sin(a))) for a in (tau * i / 14 for i in range(14))]
    curtains.piping(ring, lit(SAGE, 1.05), .016, flat=Vector((0, 1, 0)))
    knot = Vector((-side * .26, TIE - .01, Z + .08))
    for drop, swing in ((.14, .02), (.11, -.025)):
        curtains.tube([knot, knot + Vector((swing * .5, -drop * .5, .01)), knot + Vector((swing, -drop, .005))], [.012, .011, .008], lit(SAGE, 1.05),
                      sides=5, flat=Vector((0, 0, 1)))
    end = -side * OVER
    curtains.tube([Vector((end * .9, POLE, 0)), Vector((end * .9, POLE, Z + .03))], [.012, .012], BRASS, sides=6, part="Gloss", flat=Vector((0, 1, 0)))
    curtains.disc((end * .9, POLE, .003), (0, 0, 1), .03, BRASS, sides=10, part="Gloss")
    curtains.tube([(0, POLE, Z + .03), (end * 1.04, POLE, Z + .03)], [.016, .016], BRASS, sides=10, part="Gloss", flat=Vector((0, 1, 0)))
    tip = Vector((end * 1.04, POLE, Z + .03))
    curtains.tube([tip + Vector((side * .01, 0, 0)), tip, tip - Vector((side * .02, 0, 0)), tip - Vector((side * .05, 0, 0)), tip - Vector((side * .07, 0, 0))],
                  [.02, .02, .03, .026, .004], BRASS, sides=10, part="Gloss", flat=Vector((0, 1, 0)))

curtains.layer = "Rail"
curtains.tube([(-.5, POLE, Z + .03), (.5, POLE, Z + .03)], [.016, .016], BRASS, sides=10, part="Gloss", flat=Vector((0, 1, 0)))

curtains.export()
