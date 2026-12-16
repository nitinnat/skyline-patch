from math import cos, sin, tau

from kit import Detail, plane, rgb
from mathutils import Vector
from wild import basal, stem

# Wild bergamot and its beebalm kin: square leafy stems, each crowned by a shaggy round head of thin curved lavender
# tubes over a ring of pale bracts.
TUBE = rgb(0xb08ad0)
BRACT = rgb(0xd8c4e0)

plant = Detail(4609)
basal(plant, 4, .45)


def pompon(top):
    pick = plant.random
    facing, a, b = plane(Vector((0, 1, .3)))
    for i in range(7):
        angle = tau * i / 7
        out = (a * cos(angle) + b * sin(angle) - facing * .3).normalized()
        plant.petal(top, out, out.cross(facing).normalized(), .14, .09, BRACT, TUBE)
    for i in range(22):
        angle = tau * (i * .618 % 1)
        out = (a * cos(angle) + b * sin(angle) + facing * pick.uniform(.4, 1.4)).normalized()
        plant.petal(top + facing * .04, out, out.cross(facing).normalized(), pick.uniform(.15, .2), .045, TUBE, BRACT)


for top, bend in (((.04, 1.5, .03), (.02, 0, 0)), ((-.24, 1.25, .04), (-.05, 0, 0)), ((.22, 1.15, -.05), (.05, 0, 0))):
    pompon(stem(plant, top, Vector(bend), leaves=1))

plant.export()
