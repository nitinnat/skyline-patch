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
    shrub.blob(centre, radii, lit(LEAF, .78), sides=7, rings=3, lumps=.14)
for k in range(150):
    centre, radii = masses[k % len(masses)]
    up = pick.uniform(-.15, 1)
    a = pick.uniform(0, tau)
    s = (1 - up * up) ** .5
    out = Vector((s * cos(a), up, s * sin(a)))
    at = centre + Vector((out.x * radii.x, out.y * radii.y, out.z * radii.z)) * .97
    if at.y < .03:
        continue
    shade = .66 + .3 * (acos(-up) / pi) + pick.uniform(-.05, .05)
    shrub.leaflet(at, out, pick.uniform(.1, .14), lit(LEAF, shade), lift=.2)

shrub.export()
