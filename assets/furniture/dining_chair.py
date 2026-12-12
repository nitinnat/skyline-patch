from math import cos, sin

from mathutils import Vector

from kit import FLOOR, HONEY, OATMEAL, Piece, lit, spun

# A spindle-back kitchen chair in honey oak: a shaped seat on four splayed turned legs tied by an H stretcher, two
# raked back posts with a curved crest rail and five spindles, and a tied-on seat pad with a welted edge.
chair = Piece(408_7)
SEAT = .47
LEG = [(0, .016), (.08, .02), (.3, .024), (.36, .019), (.42, .025), (.62, .02), (.7, .024), (.76, .018), (1, .021)]
POST = [(0, .022), (.08, .019), (.2, .017), (.5, .015), (.85, .016), (.95, .02), (1, .018)]

seat = [(-.22, -.2), (.22, -.2), (.235, -.12), (.235, .12), (.2, .205), (.08, .225), (-.08, .225), (-.2, .205), (-.235, .12), (-.235, -.12)]
chair.slab([(x, -z) for x, z in seat], .045, (0, SEAT, 0), HONEY, spun(-1.5708, "X"), bevel=.012, shade=(.9, 1.06))

feet = {}
for x in (-.2, .2):
    for z in (-.17, .17):
        top = Vector((x * .82, SEAT - .02, z * .82))
        foot = Vector((x * 1.06, FLOOR - .01, z * 1.08))
        chair.spindle(foot, top, LEG, HONEY)
        feet[x, z] = (foot, top)
for z in (-.17, .17):
    a, b = feet[-.2, z][0].lerp(feet[-.2, z][1], .38), feet[.2, z][0].lerp(feet[.2, z][1], .38)
    chair.spindle(a, b, [(0, .012), (.5, .016), (1, .012)], lit(HONEY, .95))
mids = [feet[x, -.17][0].lerp(feet[x, -.17][1], .38).lerp(feet[x, .17][0].lerp(feet[x, .17][1], .38), .5) for x in (-.2, .2)]
chair.spindle(mids[0], mids[1], [(0, .011), (.3, .013), (.5, .017), (.7, .013), (1, .011)], lit(HONEY, .95))

crest = Vector((0, 1.0, -.235))
rake = Vector((0, .5, -.06)).normalized()
for x in (-.19, .19):
    base = Vector((x, SEAT + .02, -.175))
    chair.spindle(base, Vector((x * 1.04, crest.y + .02, crest.z)), POST, HONEY, sides=8)
    chair.lathe([(.012, crest.y + .03, HONEY), (.022, crest.y + .045, lit(HONEY, 1.1)), (.004, crest.y + .07, HONEY)],
                (x * 1.04, 0, crest.z), sides=8)
rail = [(x, .045 + .02 * cos(x * 7) - .012 * (abs(x) > .17)) for x in (-.22, -.15, -.08, 0, .08, .15, .22)]
chair.slab([(x, y) for x, y in rail] + [(x, -.05) for x, _ in reversed(rail)], .03, (0, crest.y - .03, crest.z + .005), HONEY,
           bevel=.009, shade=(.92, 1.08))
for k in range(5):
    x = -.1 + k * .05
    chair.spindle((x, SEAT + .02, -.18), (x * 1.08, crest.y - .07, crest.z + .01), [(0, .009), (.3, .011), (1, .008)], lit(HONEY, 1.02),
                  sides=6)
    chair.nail((x * 1.08, crest.y - .065, crest.z + .028), (0, 0, 1), .005, lit(HONEY, .6))

pad = (.4, .045, .36)
chair.cushion(pad, (0, SEAT + .045, .03), OATMEAL, round=.02, puff=.012)
for y in (SEAT + .066, SEAT + .026):
    chair.seam(pad, (0, 0, .03), y, OATMEAL)
for x in (-.19, .19):
    chair.tube([(x * .9, SEAT + .05, -.15), (x * .96, SEAT + .03, -.17), (x * 1.01, SEAT + .0, -.165), (x * 1.04, SEAT - .06, -.16)],
               [.006, .006, .005, .004], lit(OATMEAL, .9), sides=4, flat=Vector((0, 0, 1)))
for k in range(4):
    a = .6 + k * 1.57
    chair.nail((.11 * cos(a), SEAT + .07, .03 + .1 * sin(a)), (0, 1, 0), .006, lit(OATMEAL, .7))

chair.export()
