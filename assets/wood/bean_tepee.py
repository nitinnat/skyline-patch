from math import cos, sin, tau

from mathutils import Vector

from kit import Piece, rgb
from sticks import TWINE, lash, stick

# A bean tepee of gale wood: six long poles pushed into the ground round a circle and leant together, crossing where
# twine binds them near the top, their tips standing up past the tie, with twine run round them at three heights and a
# young bean vine twining up three of the poles, its leaves in threes.
POLES, RING, TIE, TIPS = 6, .38, 1.5, 1.72
POLE = rgb(0x8a7258)
LEAVES = (rgb(0x3f6f2a), rgb(0x86b04e))
VINE = rgb(0x5d8a34)

tepee = Piece(71703)
pick = tepee.random

poles = []
for k in range(POLES):
    a = tau * (k + .25) / POLES + pick.uniform(-.08, .08)
    foot = Vector((RING * cos(a), -.02, RING * sin(a)))
    through = Vector((.04 * cos(a + 2.6), TIE, .04 * sin(a + 2.6)))
    tip = foot + (through - foot) * (TIPS / TIE) + Vector((pick.uniform(-.02, .02), 0, pick.uniform(-.02, .02)))
    stick(tepee, foot, tip, .032, bend=.018, twigs=0, color=POLE if k % 2 else None)
    poles.append((foot, through))
lash(tepee, (0, TIE, 0), (0, 1, 0), .06, turns=5)
for y in (.35, .75, 1.12):
    ring = [foot.lerp(through, y / TIE) for foot, through in poles]
    tepee.tube([*ring, ring[0]], [.006] * (POLES + 1), TWINE, sides=4)

# The vine winds a turn and a half round each pole it climbs, a leaf of three leaflets at every node.
for foot, through in poles[::2]:
    axis = (through - foot).normalized()
    across = axis.cross(Vector((0, 1, 0))).normalized()
    up = across.cross(axis)
    reach = pick.uniform(.8, .95)
    path = []
    for k in range(17):
        t = k / 16
        turn = t * tau * 1.5
        path.append(foot.lerp(through, t * reach) + (across * cos(turn) + up * sin(turn)) * .04)
    tepee.tube(path, [.011 - .005 * k / 16 for k in range(17)], VINE, sides=4)
    for node in path[1:]:
        out = (node - foot.lerp(through, (node - foot).dot(axis) / (through - foot).length)).normalized()
        for spread in (-.6, 0, .6):
            tepee.leaf(node, out + axis * .4 + across * spread, pick.uniform(.1, .13), *LEAVES, spokes=3, rings=1, width=.7,
                       droop=.2)

tepee.export()
