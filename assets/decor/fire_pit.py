from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import Piece, lit, rgb

# A sunken fire pit: two courses of rough-dressed stones laid round a bed of ash, a stack of charred logs leant
# together in a cone over glowing coals, and tongues of flame licking up through them. The coals are the `Ember` the
# game brightens as the evening comes and each flame a `Flame` part licking about its own foot. Split logs wait by
# the ring.
STONES = [rgb(c) for c in (0x9a9386, 0xaaa294, 0x878074, 0xb2ab9c, 0x908a7c)]
ASH = rgb(0x3b3430)
CHAR = rgb(0x3a2a1e)
BARK = rgb(0x6b4a32)
GRAIN = rgb(0xdcbb8a)
COALS = [rgb(c) for c in (0x6a1e10, 0x8a2e14, 0xb8401a, 0xd8601e)]

pit = Piece(339)
pick = pit.random

pit.slab([(.31 * cos(tau * k / 14), .31 * sin(tau * k / 14)) for k in range(14)], .02, (0, .01, 0), ASH, Matrix.Rotation(pi / 2, 4, "X"),
         shade=(.7, 1))
for course, (count, radius, y, turn) in enumerate(((13, .36, 0, 0), (12, .345, .09, .5))):
    for k in range(count):
        a0, a1 = tau * (k + turn) / count + .018, tau * (k + 1 + turn) / count - .018
        inner, outer = radius - .065, radius + .065 + pick.uniform(-.01, .01)
        outline = [(inner * cos(a0), inner * sin(a0)), (inner * cos(a1), inner * sin(a1)), (outer * cos(a1), outer * sin(a1)),
                   (outer * cos((a0 + a1) / 2) * 1.02, outer * sin((a0 + a1) / 2) * 1.02), (outer * cos(a0), outer * sin(a0))]
        tall = .09 + pick.uniform(-.008, .012) - .01 * course
        pit.slab(outline, tall, (0, y + tall / 2 + pick.uniform(0, .004), 0), pick.choice(STONES), Matrix.Rotation(pi / 2, 4, "X")
                 @ Matrix.Rotation(pick.uniform(-.03, .03), 4, "X"), bevel=.012, shade=(.72, 1.08))

# The coals, a bed of embers and a few lumps on it, under five charred logs leant together in a cone.
pit.blob((0, .03, 0), (.22, .02, .22), COALS[0], sides=10, rings=2, lumps=.15, part="Ember")
for k in range(9):
    a, d = pick.uniform(0, tau), pick.uniform(.03, .2)
    size = pick.uniform(.022, .036)
    pit.blob((cos(a) * d, .045, sin(a) * d), (size, size * .6, size * .9), pick.choice(COALS), sides=5, rings=2, lumps=.2, part="Ember")
for k in range(5):
    a = tau * k / 5 + .3
    foot = Vector((cos(a) * .2, .035, sin(a) * .2))
    head = Vector((cos(a) * .02, .23, sin(a) * .02))
    pit.tube([foot, foot.lerp(head, .5), head], [.02, .019, .015], lit(CHAR, pick.uniform(.9, 1.15)), sides=6)

pit.flame((0, .04, 0), .42, (.02, -.01), .09, part="Flame")
for k in range(6):
    a = tau * k / 6 + pick.uniform(-.3, .3)
    d = pick.uniform(.07, .13)
    pit.flame((cos(a) * d, .04, sin(a) * d), pick.uniform(.16, .28), (cos(a) * .05, sin(a) * .05), pick.uniform(.05, .065), part=f"Flame{k}")

# Split logs stacked by the ring, their sawn ends pale.
for x, y, z, turn in ((.26, .042, .34, .5), (.31, .042, .25, .62), (.285, .11, .295, .56)):
    along = Vector((cos(turn), 0, -sin(turn))) * .15
    at = Vector((x, y, z))
    pit.tube([at - along, at + along], [.04, .04], lit(BARK, pick.uniform(.9, 1.1)), sides=7)
    for end in (-1, 1):
        middle = at + along * end * 1.01
        side = along.normalized().cross(Vector((0, 1, 0)))
        disc = [middle + .036 * (cos(tau * i / 7) * side + sin(tau * i / 7) * Vector((0, 1, 0))) for i in range(7)]
        if (disc[1] - disc[0]).cross(disc[2] - disc[0]).dot(along * end) < 0:
            disc.reverse()
        pit.face(disc, [lit(GRAIN, pick.uniform(.9, 1.05)) for _ in disc], weather=False)

pit.export()
