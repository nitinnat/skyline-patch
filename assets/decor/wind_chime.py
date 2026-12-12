from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb

# A shepherd's hook of black iron in a flat stone, with a scroll curled under its crook, and a chime hung from its tip:
# a turned wooden crown, six brass tubes round a striker, and a leaf-shaped sail below that catches the wind. The
# chime is one hanging part, which swings from the hook as a whole.
STONE = rgb(0xa59d90)
WOOD = rgb(0x7a5232)
CORD = rgb(0x3a3430)
BRASS = rgb(0xd2b26e)
SAIL = rgb(0xc4774c)
HOOK = Vector((.36, 1.86, 0))
LENGTHS = (.52, .47, .43, .39, .35, .31)

chime = Piece(318)
pick = chime.random

chime.lathe([(.1, 0, lit(STONE, .8)), (.105, .025, STONE), (.085, .055, lit(STONE, 1.1)), (.03, .06, lit(STONE, 1.05))], (0, 0, 0), sides=9, smooth=False)
bend = [Vector((HOOK.x / 2 - HOOK.x / 2 * cos(a), HOOK.y + HOOK.x / 2 * sin(a), 0)) for a in (pi * k / 6 for k in range(1, 7))]
chime.tube([Vector((0, .04, 0)), Vector((0, 1.2, 0)), Vector((0, HOOK.y, 0)), *bend], [.024, .021, .019, .018, .018, .017, .016, .016, .016],
           IRON, sides=6, flat=Vector((0, 0, 1)))
curl = [Vector((.012 + .07 * t * cos(5 * t), HOOK.y - .06 - .08 * t + .05 * t * sin(5 * t), 0)) for t in (k / 7 for k in range(8))]
chime.tube(curl, [.009] * 7 + [.012], IRON, sides=4, flat=Vector((0, 0, 1)))
chime.lathe([(.022, 0, IRON), (.026, .014, lit(IRON, 1.3)), (.001, .03, IRON)], HOOK + Vector((0, -.03, 0)), sides=6)

# The chime: a cord to a turned crown, a tube on a cord of its own at each of six points round it, and the striker
# and sail hung on one long cord through the middle.
crown = HOOK.y - .2
chime.tube([HOOK + Vector((0, -.01, 0)), Vector((HOOK.x, crown + .07, 0))], [.005, .005], CORD, sides=3, part="Hang", flat=Vector((0, 0, 1)))
chime.lathe([(.12, 0, lit(WOOD, .75)), (.13, .012, WOOD), (.13, .026, lit(WOOD, 1.1)), (.08, .05, WOOD), (.02, .066, lit(WOOD, 1.15)), (.001, .07, WOOD)],
            (HOOK.x, crown, 0), sides=10, part="Hang")
top = crown - .04
for k, length in enumerate(LENGTHS):
    a = tau * k / 6 + .3
    at = Vector((HOOK.x + cos(a) * .095, top, sin(a) * .095))
    chime.tube([at + Vector((0, .04, 0)), at], [.003, .003], CORD, sides=3, part="Hang", flat=Vector((0, 0, 1)))
    chime.tube([at, at - Vector((0, length, 0))], [.017, .017], lit(BRASS, pick.uniform(.94, 1.08)), sides=6, part="Hang", flat=Vector((0, 0, 1)))
striker = top - .3
chime.tube([Vector((HOOK.x, crown, 0)), Vector((HOOK.x, striker - .3, 0))], [.004, .004], CORD, sides=3, part="Hang", flat=Vector((0, 0, 1)))
chime.lathe([(.05, 0, lit(WOOD, .85)), (.05, .016, WOOD), (.001, .018, lit(WOOD, 1.15))], (HOOK.x, striker - .008, 0), sides=10, part="Hang")
leaf = [(.1 * sin(pi * t) ** .8 * (1 - .3 * t) * side, -.28 * t) for side in (1, -1) for t in (k / 6 for k in range(1, 6))]
chime.slab([(0, 0)] + leaf[:5] + [(0, -.28)] + leaf[5:][::-1], .012, (HOOK.x, striker - .3, 0), SAIL, Matrix.Rotation(.35, 4, "Y"), part="Hang",
           shade=(.82, 1.08))

chime.export()
