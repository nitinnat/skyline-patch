from math import cos, sin, tau

from kit import UP, Detail, heading, lit, mix, plane, ring, rgb
from mathutils import Vector

# A meadow daisy: a rosette of spoon-shaped leaves at its foot, a slender stem and an open head of narrow white ray
# petals, a few flushed pink at the tip, round a raised golden disc; a closed bud stands beside it.
LEAF = rgb(0x5d8f42)
PETAL = rgb(0xf6f2e4)
FLUSH = rgb(0xeab6c4)
DISC = rgb(0xe9b43a)

daisy = Detail(4454)
pick = daisy.random
for k in range(3):
    out = heading(k * 2.2 + .4)
    daisy.blade(out * .02, out, pick.uniform(.4, .5), .16, .85, daisy.tone(LEAF, .06), lit(LEAF, 1.15))
top = Vector((.06, 1.55, .04))
daisy.stalk([Vector((0, 0, 0)), Vector((.03, .8, 0)), top], .06, LEAF)
facing, a, b = plane(Vector((0, 1, .45)))
for i in range(13):
    angle = tau * (i + pick.uniform(-.15, .15)) / 13
    along = (a * cos(angle) + b * sin(angle) + facing * .12).normalized()
    tip = mix(PETAL, FLUSH, .45) if i % 4 == 1 else lit(PETAL, 1.04)
    daisy.petal(top + along * .08, along, along.cross(facing), pick.uniform(.32, .38), .09, PETAL, tip)
daisy.fan(top + facing * .02, a, b, .1, ring(8, .82), (0, 0, 1.12), DISC, cup=-.5, up=facing)
bud = Vector((-.18, 1.05, -.04))
daisy.stalk([Vector((0, .3, 0)), bud], .04, LEAF, heading(2))
daisy.fan(bud, UP.cross(Vector((0, 0, 1))), Vector((0, 0, 1)), .06, ring(5, .9), (0, 0, 1.1), mix(PETAL, FLUSH, .3), cup=-2.5)

daisy.export()
