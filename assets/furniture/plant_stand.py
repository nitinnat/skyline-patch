from math import cos, sin, tau

from mathutils import Vector

from kit import BRASS, FLOOR, HONEY, Piece, lit

# A three-legged plant stand in honey oak: a dished top with a raised lip, splayed legs tied by a ring shelf, brass
# ferrules on their feet, and on top a terracotta pot on its saucer with a trailing pothos spilling over the rim.
stand = Piece(408_1)
TOP = .62

stand.lathe([(.15, TOP - .035, lit(HONEY, .78)), (.19, TOP - .03, lit(HONEY, .86)), (.205, TOP - .015, HONEY), (.208, TOP + .012, lit(HONEY, 1.06)),
             (.198, TOP + .018, lit(HONEY, 1.12)), (.188, TOP + .012, lit(HONEY, .96)), (.185, TOP, lit(HONEY, .92)), (.0, TOP, lit(HONEY, .95))],
            (0, 0, 0), sides=28)
stand.lathe([(.15, .265, lit(HONEY, .8)), (.188, .27, HONEY), (.196, .285, lit(HONEY, 1.08)), (.186, .292, lit(HONEY, 1.1)), (.0, .292, lit(HONEY, 1.1))],
            (0, 0, 0), sides=24)
for k in range(3):
    a = tau * k / 3 + .5
    out = Vector((cos(a), 0, sin(a)))
    head, foot = Vector((0, TOP - .03, 0)) + out * .14, Vector((0, FLOOR, 0)) + out * .23
    middle = (head + foot) / 2
    stand.tube([head, head.lerp(foot, .2), middle + out * .004, head.lerp(foot, .8), foot], [.019, .021, .02, .017, .014], HONEY, sides=8,
               flat=out.cross(Vector((0, 1, 0))))
    stand.tube([foot + Vector((0, .055, 0)) - out * .006, foot + Vector((0, -.004, 0))], [.0165, .0155], BRASS, sides=8, part="Gloss",
               flat=out.cross(Vector((0, 1, 0))))
    for y in (TOP - .1, .25):
        t = (head.y - y) / (head.y - foot.y)
        stand.nail(head.lerp(foot, t) + out * .02, out, .008, lit(HONEY, .6))

stand.clay_pot((0, TOP, 0), .105, .15)
stand.pothos((0, TOP + .135, 0), .27, "blooming", turn=.4)

stand.export()
