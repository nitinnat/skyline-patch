from math import cos, sin, tau

from kit import Detail, heading, lit, mix, plane, rgb
from mathutils import Vector

# A bluebell: two strap leaves and a stem arching over at its top, hung along one side with nodding bells that shrink
# towards the tip, each bell's mouth flared into curled-back points, pale inside.
LEAF = rgb(0x4f8a44)
BELL = rgb(0x8f7fd6)
INSIDE = rgb(0xf2e4a6)

bluebell = Detail(4456)
pick = bluebell.random
for k in range(2):
    out = heading(k * 3 + .3)
    bluebell.blade(out * .02, out, pick.uniform(.7, .85), .12, .7, bluebell.tone(LEAF, .06), lit(LEAF, 1.12))


def arch(t):
    return Vector((.42 * t ** 2.2, 1.6 * t - .2 * t ** 3, .1 * t ** 2))


bluebell.stalk([arch(t / 4) for t in range(5)], .055, LEAF)


# A bell hanging from `at` along `axis`, `size` long: closed at its shoulder, widening to a mouth of five points.
def bell(at, axis, size):
    axis, a, b = plane(axis)
    vertices, colors = [at], [lit(BELL, .72)]
    for i in range(5):
        angle = tau * i / 5
        out = a * cos(angle) + b * sin(angle)
        vertices.append(at + axis * size * .35 + out * size * .24)
        colors.append(lit(BELL, .88))
    for i in range(5):
        angle = tau * (i + .5) / 5
        out = a * cos(angle) + b * sin(angle)
        vertices.append(at + axis * size + out * size * .36)
        colors.append(BELL)
    for i in range(5):
        angle = tau * i / 5
        out = a * cos(angle) + b * sin(angle)
        vertices.append(at + axis * size * 1.08 + out * size * .55 - axis * size * .18)
        colors.append(mix(BELL, INSIDE, .55))
    faces = [(0, 1 + i, 1 + (i + 1) % 5) for i in range(5)]
    faces += [(1 + i, 6 + i, 1 + (i + 1) % 5) for i in range(5)]
    faces += [(1 + (i + 1) % 5, 6 + i, 6 + (i + 1) % 5) for i in range(5)]
    faces += [(6 + (i - 1) % 5, 11 + i, 6 + i) for i in range(5)]
    bluebell.mesh(vertices, faces, colors)


for k in range(4):
    t = .58 + .13 * k
    at = arch(t)
    hang = Vector((.12, -1, .35 if k % 2 else .15)).normalized()
    bell(at, hang, .3 - .04 * k)

bluebell.export()
