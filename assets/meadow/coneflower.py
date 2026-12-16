from kit import Detail, lit, rgb
from mathutils import Vector
from wild import basal, head, stem

# Purple coneflower: a clump of rough lance leaves and a stiff stem holding a head of drooping rose-purple rays round a
# domed, spiny orange-brown cone; a second head, younger and less drooped, stands lower beside it.
RAY = rgb(0xc8649a)
TIP = rgb(0xe6a2c4)
CONE = rgb(0xa8582a)

plant = Detail(4601)
basal(plant, 4, .55)
top = stem(plant, (.06, 1.6, .04), Vector((.03, 0, 0)))
head(plant, top, Vector((0, 1, .5)), 13, .36, RAY, TIP, CONE, droop=.55, cone=.08)
side = stem(plant, (-.24, 1.2, -.02), Vector((-.05, 0, 0)), leaves=0)
head(plant, side, Vector((-.3, 1, .4)), 11, .28, lit(RAY, 1.06), TIP, CONE, droop=.3, cone=.06)

plant.export()
