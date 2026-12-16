from kit import GOLDEN, Detail, across, heading, lit, rgb
from wild import LANCE

# A young wildflower in its first season: a low, flat rosette of soft lance leaves in two rings, the inner ones
# smaller, fresher and more upright.
LEAF = rgb(0x5e9a46)

plant = Detail(4616)
pick = plant.random
for k in range(11):
    inner = k >= 6
    out = heading(k * GOLDEN, .5 if inner else .18).normalized()
    color = lit(plant.tone(LEAF, .06), 1.12 if inner else .96)
    plant.fan(out * .02, out, across(out), (.32 if inner else .48) * pick.uniform(.9, 1.08), LANCE, (.4, 0, 1.12), color, cup=.25)

plant.export()
