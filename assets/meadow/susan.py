from kit import Detail, rgb
from mathutils import Vector
from wild import basal, head, stem

# Black-eyed Susan and its yellow kin: hairy lance leaves at the foot and branching stems, each with a bright golden
# daisy of broad rays round a dark, domed eye.
RAY = rgb(0xf1b51e)
TIP = rgb(0xf8d45a)
EYE = rgb(0x3c2617)

plant = Detail(4602)
basal(plant, 5, .5, width=.2)
for top, facing, bend in (((.04, 1.5, .03), (0, 1, .5), (.02, 0, 0)), ((-.26, 1.25, .05), (-.4, 1, .45), (-.06, 0, 0)), ((.24, 1.1, -.04), (.4, 1, .35), (.05, 0, 0))):
    head(plant, stem(plant, top, Vector(bend), leaves=0), Vector(facing), 12, .3, RAY, TIP, EYE, droop=.15, cone=.04, width=.12)

plant.export()
