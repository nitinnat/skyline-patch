from kit import Detail, rgb
from mathutils import Vector
from wild import basal, head, stem

# Indian blanket and its gaillardia kin: a low leafy clump with two heads of broad fanned rays, red at the heart and
# yellow at their toothed tips, round a domed maroon disc.
RAY = rgb(0xc8382a)
TIP = rgb(0xf3c23a)
DISC = rgb(0x6a2a1e)

plant = Detail(4603)
basal(plant, 5, .45, width=.16)
head(plant, stem(plant, (.05, 1.3, .04), Vector((.03, 0, 0))), Vector((0, 1, .55)), 11, .3, RAY, TIP, DISC, droop=.1, cone=.05, width=.16)
head(plant, stem(plant, (-.22, 1.05, 0), Vector((-.05, 0, 0)), leaves=0), Vector((-.35, 1, .4)), 10, .26, RAY, TIP, DISC, cone=.04, width=.15)

plant.export()
