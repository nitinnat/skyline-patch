from math import cos, pi, sin, tau

from mathutils import Vector

from kit import BRASS, Piece, lit, rgb

# Heavy velvet curtains in forest green for a window of any width, their backs on the wall at z = 0: a pair of full
# drapes in deep folds, swept back behind curved brass holdbacks at sill height and pooling on the floor, under a pelmet board
# upholstered in the same velvet, edged in brass braid and hung with tassels at its ends. Each drape, with the pelmet's
# return and its tassels beyond the window's edge, is drawn about its own edge of the window, at x = 0, under `Left` or
# `Right`; the pelmet's face between the edges is a length of one under `Rail`, for the game to stretch to the window's
# width.
curtains = Piece(650_6)
VELVET = rgb(0x3e5a47)
TOP, TIE, FOOT = 2.6, 1.12, .055
Z = .1
TIE_T = (TOP - TIE) / (TOP - FOOT)
OVER = .45
PELMET = (.3, .14)
FACE = Z + .08


def ease(t):
    return (1 - cos(pi * t)) / 2


def across(t):
    top, tie, foot = (-.38, .12), (-.26, -.12), (-.42, .06)
    if t < TIE_T:
        k = ease(t / TIE_T)
        return tuple(a + (b - a) * k for a, b in zip(top, tie))
    k = ease((t - TIE_T) / (1 - TIE_T)) ** .6
    return tuple(a + (b - a) * k for a, b in zip(tie, foot))


def depth(t):
    return .07 + .07 * ease(min(1, abs(t - TIE_T) / .5)) - .045 * max(0, 1 - abs(t - TIE_T) / .08)


for layer, side in (("Left", 1), ("Right", -1)):
    curtains.layer = layer
    mirrored = (lambda t: tuple(sorted(-x for x in across(t)))) if side < 0 else across
    curtains.drape(mirrored, TOP, FOOT, Z - .02, 4, depth, VELVET, rows=26)
    a, b = mirrored(1)
    for k in range(9):
        x = a + (b - a) * (k + .5) / 9
        curtains.blob((x, FOOT - .02, Z + .05 + .03 * sin(k * 1.7)), (.04, .025, .07), lit(VELVET, .9), sides=6, rings=2, lumps=.15)
    hook = Vector((-side * .32, TIE, 0))
    curtains.roundel([(.035, 0, lit(BRASS, .8)), (.035, .01, BRASS), (.02, .02, BRASS)], hook, sides=14, part="Gloss")
    arm = [hook + Vector((side * dx, 0, dz)) for dx, dz in ((0, .02), (-.01, .12), (.03, .2), (.1, .23), (.18, .22), (.22, .19))]
    curtains.tube(arm, [.011] * 6, BRASS, sides=6, part="Gloss")
    curtains.lathe([(.012, -.02, BRASS), (.022, 0, lit(BRASS, 1.25)), (.012, .02, BRASS)], arm[-1], sides=10, part="Gloss")
    end = -side * OVER
    curtains.box((OVER, PELMET[0], .03), (end / 2, TOP + .06, FACE - .015), lit(VELVET, 1.04), bevel=.012, shade=(.86, 1.04), spread=0,
                 skip=("+x" if side > 0 else "-x",))
    curtains.box((OVER, .03, PELMET[1]), (end / 2, TOP + .225, FACE - PELMET[1] / 2), lit(VELVET, .86), bevel=.008, spread=0,
                 skip=("+x" if side > 0 else "-x",))
    curtains.box((.03, PELMET[0], PELMET[1]), (end, TOP + .06, FACE - PELMET[1] / 2), lit(VELVET, .92), bevel=.012, shade=(.86, 1.04))
    for y in (TOP - .085, TOP + .205):
        curtains.tube([(0, y, FACE + .002), (end, y, FACE + .002), (end + side * -.017, y, FACE - .02), (end + side * -.017, y, Z - .04)],
                      [.008] * 4, BRASS, sides=5, part="Gloss", flat=Vector((0, 1, 0)))
    tassel = Vector((end - side * .02, TOP - .09, FACE + .01))
    curtains.tube([tassel, tassel - Vector((0, .07, 0))], [.003, .003], lit(BRASS, .9), sides=4, part="Gloss", flat=Vector((0, 0, 1)))
    curtains.lathe([(.006, -.07, BRASS), (.018, -.085, lit(BRASS, 1.2)), (.014, -.1, BRASS), (.03, -.18, lit(BRASS, .85)), (.024, -.19, BRASS),
                    (.002, -.195, BRASS)], tassel, sides=10, part="Gloss")

curtains.layer = "Rail"
curtains.box((1, PELMET[0], .03), (0, TOP + .06, FACE - .015), lit(VELVET, 1.04), bevel=.012, shade=(.86, 1.04), spread=0, skip=("-x", "+x"))
for y in (TOP - .085, TOP + .205):
    curtains.tube([(-.5, y, FACE + .002), (.5, y, FACE + .002)], [.008, .008], BRASS, sides=5, part="Gloss", flat=Vector((0, 1, 0)))
curtains.box((1, .03, PELMET[1]), (0, TOP + .225, FACE - PELMET[1] / 2), lit(VELVET, .86), bevel=.008, spread=0, skip=("-x", "+x"))

curtains.export()
