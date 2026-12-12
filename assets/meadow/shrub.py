from math import acos, cos, pi, sin, tau

from kit import Detail, lit, rgb
from mathutils import Vector

# A wild shrub on the land for sale: an irregular bush of a few leafy masses heaped off-centre, shaded dark in its
# hollows and underneath, and clothed in small pointed leaves that catch the light along its top.
LEAF = rgb(0xe6eedc)

shrub = Detail(4457)
pick = shrub.random
masses = [(Vector((0, .34, 0)), Vector((.34, .3, .3)))]
for k in range(4):
    a = tau * k / 4 + pick.uniform(-.4, .4)
    r = pick.uniform(.2, .28)
    size = pick.uniform(.2, .27)
    masses.append((Vector((cos(a) * r, size * .85 + pick.uniform(0, .08), sin(a) * r)), Vector((size, size * .85, size))))
for centre, radii in masses:
    shrub.blob(centre, radii, lit(LEAF, .78), sides=8, rings=4, lumps=.05)
for k in range(120):
    centre, radii = masses[k % len(masses)]
    up = pick.uniform(-.15, 1)
    a = pick.uniform(0, tau)
    s = (1 - up * up) ** .5
    out = Vector((s * cos(a), up, s * sin(a)))
    onto = lambda p, centre=centre, radii=radii: centre + (p - centre) * (1.01 / Vector(((p - centre)[i] / radii[i] for i in range(3))).length)
    at = onto(centre + out)
    if at.y < .03:
        continue
    shade = .64 + .5 * (acos(-up) / pi) + pick.uniform(-.08, .04)
    shrub.leaflet(at, out, pick.uniform(.12, .17), lit(LEAF, shade), onto)

shrub.export()
