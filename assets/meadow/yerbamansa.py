from kit import Detail, rgb
from mathutils import Vector
from wild import basal, head, stem

# Yerba mansa: a clump of broad oval leaves and stems each holding a ring of white bracts, faintly flushed at the
# tip, round a tall conical spike of tiny flowers.
BRACT = rgb(0xf6f3ec)
FLUSH = rgb(0xf0d6cc)
CONE = rgb(0xdedcb6)
LEAF = rgb(0x6a9257)

plant = Detail(4626)
basal(plant, 7, .55, width=.32, lean=.9, color=LEAF)
for top, facing in (((.04, 1.05, .02), (0, 1, .3)), ((-.22, .9, .05), (-.4, 1, .3)), ((.2, .82, -.04), (.4, 1, .2))):
    top = stem(plant, top, Vector((.02, 0, 0)), leaves=0, color=LEAF)
    head(plant, top, Vector(facing), 7, .2, BRACT, FLUSH, CONE, droop=.1, cone=.22, width=.16)

plant.export()
