from math import cos, sin, tau

from mathutils import Vector

from kit import Piece, lit, mix, rgb

# Three flat flagstones bedded in the turf, worn smooth on top, lichened, and darker where the edges go into the soil.
STONES = [rgb(c) for c in (0xb9b3a6, 0xa8a297, 0xc3bdb0)]
LICHEN = [rgb(c) for c in (0xd6cf9c, 0x9aa37a, 0xe4e0d2)]
SOIL = rgb(0x4d3b2b)
GRASS = [rgb(c) for c in (0x5b8a3c, 0x6f9b45, 0x4a7a35)]

path = Piece(302)
pick = path.random


def stone(x, z, rx, rz, color, sides=11):
    shape = [pick.uniform(.86, 1.08) for _ in range(sides)]
    spin = pick.uniform(0, tau)
    rings = [(1.04, -.012, .55), (1.0, .026, .78), (.9, .04, .97), (.62, .047, 1.03), (.3, .05, 1.05)]
    vertices, colors, faces = [], [], []
    for k, (reach, y, shade) in enumerate(rings):
        for i in range(sides):
            a = spin + tau * i / sides
            p = Vector((x + cos(a) * rx * reach * shape[i], y + pick.uniform(-.002, .002), z + sin(a) * rz * reach * shape[i]))
            tone = lit(color, shade * pick.uniform(.94, 1.05))
            if k >= 2 and pick.random() < .3:
                tone = mix(tone, pick.choice(LICHEN), pick.uniform(.25, .55))
            if k == 0:
                tone = mix(tone, SOIL, .45)
            vertices.append(p)
            colors.append(tone)
            if k:
                b, c = k * sides + i, k * sides + (i + 1) % sides
                faces.append((b, c, c - sides, b - sides))
    vertices.append(Vector((x, .051, z)))
    colors.append(lit(color, 1.06))
    top = len(rings) - 1
    faces.extend((top * sides + (i + 1) % sides, top * sides + i, len(vertices) - 1) for i in range(sides))
    path.surface(vertices, faces, colors, smooth=True)


def tuft(x, z, blades=5):
    for _ in range(blades):
        a = pick.uniform(0, tau)
        lean = Vector((cos(a), 0, sin(a))) * pick.uniform(.01, .03)
        h = pick.uniform(.04, .075)
        across = Vector((-sin(a), 0, cos(a))) * .007
        foot = Vector((x + pick.uniform(-.02, .02), 0, z + pick.uniform(-.02, .02)))
        color = pick.choice(GRASS)
        path.face([foot - across, foot + across, foot + lean + Vector((0, h, 0))], [lit(color, .6), lit(color, .6), lit(color, 1.25)])


for (x, z, rx, rz), color in zip(((-.17, -.2, .25, .19), (.2, .05, .22, .18), (-.1, .28, .2, .16)), STONES):
    stone(x, z, rx, rz, color)
for x, z, r in ((.1, -.27, .03), (.3, -.14, .022), (-.36, .05, .026), (.13, .3, .02), (.32, .26, .024)):
    path.lathe([(r, -.005, lit(STONES[1], .7)), (r * 1.05, r * .5, STONES[1]), (r * .6, r * .95, lit(STONES[2], 1.08)),
                (.002, r, lit(STONES[2], 1.1))], (x, 0, z), sides=5)
for x, z in ((.08, -.08), (-.34, .2), (.36, .02), (.02, .4)):
    tuft(x, z)

path.export()
