from kit import Detail, rgb
from mathutils import Vector
from wild import basal, spike, stem

# Firecracker penstemon: a rosette of smooth blue-green leaves and slender stems hung along one side with narrow
# scarlet tubes.
TUBE = rgb(0xd4302a)
LEAF = rgb(0x5d8a6a)

plant = Detail(4605)
basal(plant, 5, .4, width=.2, color=LEAF)
for top in ((.04, 1.6, .03), (-.2, 1.3, .05), (.2, 1.2, -.03)):
    top = stem(plant, top, Vector((.02, 0, 0)), leaves=0, color=LEAF)
    spike(plant, Vector(top) * .55, top, 9, TUBE, size=.1, open_=.9)

plant.export()
