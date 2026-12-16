from kit import Detail, lit, rgb
from mathutils import Vector
from wild import basal, spike, stem

# Blazing star: grassy leaves crowding a stiff stem whose top third is a dense spike of fluffy rose-purple florets,
# opening from the top down, and a shorter spike beside it.
FLORET = rgb(0xa456b8)
GRASS = rgb(0x5a8a40)

plant = Detail(4604)
basal(plant, 7, .6, width=.08, lean=.5, color=GRASS)
for top, low, count in (((.04, 1.9, .02), .95, 16), ((-.18, 1.45, .06), .8, 11)):
    top = stem(plant, top, Vector((.01, 0, 0)), leaves=0, color=GRASS)
    spike(plant, Vector(top) * low, top, count, lit(FLORET, 1.04), size=.12, open_=.35)

plant.export()
