from math import cos, sin, tau

from kit import Detail, across, heading, plane, rgb
from mathutils import Vector
from wild import stem

# Eastern red columbine: a mound of lobed, scalloped leaves and wiry arching stems hung with nodding flowers, five red
# spurs swept up above a yellow skirt.
SPUR = rgb(0xd0302c)
SKIRT = rgb(0xf4d050)
LEAF = rgb(0x6a9a6a)
LOBED = ((0, 0, .7), (.5, -.55, .95), (.75, -.3, .9), (1, -.15, 1.05), (.9, 0, .95), (1, .15, 1.05), (.75, .3, .9), (.5, .55, .95))

plant = Detail(4613)
for k in range(7):
    out = heading(k * .9, .35).normalized()
    plant.fan(out * .2 + Vector((0, .25, 0)), out, across(out), .22, LOBED, (.4, 0, 1.12), plant.tone(LEAF, .06), cup=.25)


def nodding(at):
    hang, a, b = plane(Vector((.15, -1, .3)))
    for i in range(5):
        angle = tau * i / 5
        out = a * cos(angle) + b * sin(angle)
        plant.petal(at, (out * .35 - hang).normalized(), out.cross(hang).normalized(), .26, .08, SPUR, SPUR)
        plant.petal(at, (out * .5 + hang).normalized(), out.cross(hang).normalized(), .16, .09, SKIRT, SKIRT)


for top, bend in (((.25, 1.45, .05), (.1, .12, 0)), ((-.22, 1.3, .03), (-.08, .1, 0)), ((.05, 1.15, -.1), (.04, .08, 0))):
    nodding(stem(plant, top, Vector(bend), leaves=0, color=LEAF))

plant.export()
