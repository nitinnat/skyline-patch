from kit import Detail, UP, heading, rgb
from mathutils import Vector
from wild import stem

# A wildflower gone over: dry tawny stems standing through autumn and winter, each topped by a dark seed head, some
# bare cones and some with a few shrivelled rays still hanging, left standing for the birds and overwintering insects.
STRAW = rgb(0xb89a68)
HEAD = rgb(0x4a3422)

plant = Detail(4617)
pick = plant.random
for k in range(4):
    out = heading(k * 1.7)
    top = stem(plant, out * (.2 if k else 0) + Vector((0, 1.5 - .15 * k, 0)), out * .04, leaves=1 if k < 2 else 0, color=STRAW)
    plant.blob(top + UP * .04, Vector((.07, .1, .07)), plant.tone(HEAD, .08), sides=6, rings=3, lumps=.15)
    if k % 2:
        for i in range(5):
            hang = (heading(i * 1.26 + k) * .5 - UP).normalized()
            plant.petal(top, hang, heading(i * 1.26 + k + 1.57), pick.uniform(.12, .18), .05, STRAW, rgb(0x8a6a44))

plant.export()
