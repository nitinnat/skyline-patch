from kit import GOLDEN, UP, Detail, across, heading, rgb
from mathutils import Vector

# A low mat of clover: trefoils on short stalks at a few heights, each leaflet a notched heart, cupped a little and
# pale through its middle where white clover carries its chevron.
LEAF = rgb(0xd6e8bc)
STALK = rgb(0xc4d8a6)
LEFT = ((0, 0, .72), (.3, -.3, .95), (.74, -.44, 1), (1, -.2, 1), (.86, 0, .9))
HEART = (*LEFT, *((a, -s, k) for a, s, k in LEFT[3:0:-1]))

clover = Detail(4452)
pick = clover.random
for k in range(7):
    spot = heading(k * GOLDEN) * (.1 + .32 * (k / 6) ** .6)
    top = Vector((spot.x, pick.uniform(.18, .42), spot.z))
    clover.stalk([spot, top], .035, STALK, heading(k))
    spin = pick.uniform(0, 6.3)
    color = clover.tone(LEAF, .07)
    for i in range(3):
        out = heading(spin + i * 2.094, -.12).normalized()
        clover.fan(top, out, across(out), pick.uniform(.2, .25), HEART, (.5, 0, 1.18), color, cup=.25)

clover.export()
