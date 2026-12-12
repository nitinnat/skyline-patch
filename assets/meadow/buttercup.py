from math import cos, sin, tau

from kit import Detail, across, heading, lit, plane, ring, rgb
from mathutils import Vector

# A meadow buttercup: two deeply lobed leaves at its foot and a branching stem holding a glossy, cupped flower and a
# smaller one beside it, each of five rounded petals round a green-gold knot of stamens.
LEAF = rgb(0x5a8c3e)
PETAL = rgb(0xf3c94a)
HEART = rgb(0xd9902a)
# One lobed leaf, three fingers wide, from its stalk outwards.
LOBED = ((0, 0, .7), (.45, -.55, .95), (.6, -.25, .9), (1, -.2, 1.05), (.85, 0, .92), (1, .2, 1.05), (.6, .25, .9), (.45, .55, .95))
# A rounded petal, from its claw to its broad end.
ROUND = ((0, 0, .85), (.6, -.42, 1), (1, -.18, 1.05), (1, .18, 1.05), (.6, .42, 1))

buttercup = Detail(4455)
pick = buttercup.random
for k in range(2):
    out = heading(k * 2.8 + .5, .35).normalized()
    buttercup.fan(out * .05, out, across(out), .32, LOBED, (.45, 0, 1.12), buttercup.tone(LEAF, .06), cup=.3)


def bloom(at, facing, size):
    facing, a, b = plane(facing)
    for i in range(5):
        angle = tau * (i + pick.uniform(-.1, .1)) / 5
        along = (a * cos(angle) + b * sin(angle) + facing * .55).normalized()
        buttercup.fan(at, along, along.cross(facing).normalized(), size, ROUND, (.45, 0, 1.18), PETAL, cup=-.15, up=facing)
    buttercup.fan(at + facing * size * .12, a, b, size * .22, ring(5, .85), (0, 0, 1.1), HEART, cup=-1, up=facing)


top = Vector((.05, 1.5, .03))
fork = Vector((.02, .95, 0))
buttercup.stalk([Vector((0, 0, 0)), fork, top], .05, LEAF)
side = Vector((-.22, 1.22, .05))
buttercup.stalk([fork, side], .035, LEAF, heading(1))
bloom(top, Vector((0, 1, .5)), .26)
bloom(side, Vector((-.4, 1, .4)), .19)

buttercup.export()
