from kit import GOLDEN, Detail, across, heading, rgb
from mathutils import Vector
from wild import spike, stem

# Lupine and the blue penstemons: palmate leaves of narrow fingers on short stalks, and upright spikes of blue-violet
# pea flowers, paler and still in bud towards their tips.
FLOWER = rgb(0x5a62c8)
LEAF = rgb(0x5c8c48)
FINGER = ((0, 0, .8), (.5, -.16, .95), (1, 0, 1.1), (.5, .16, .95))

plant = Detail(4606)
pick = plant.random
for k in range(5):
    out = heading(k * GOLDEN)
    at = out * .18 + Vector((0, pick.uniform(.25, .45), 0))
    plant.stalk([out * .03, at], .03, LEAF, out)
    for i in range(7):
        finger = heading(i * .9 + k, .2).normalized()
        plant.fan(at, finger, across(finger), .2, FINGER, (.3, 0, 1.08), plant.tone(LEAF, .05))
for top in ((.03, 1.55, .02), (-.2, 1.3, .06)):
    top = stem(plant, top, Vector((0, 0, 0)), leaves=0, color=LEAF)
    spike(plant, Vector(top) * .5, top, 14, FLOWER, size=.11, open_=.55)

plant.export()
