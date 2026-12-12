from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import Piece, lit, mix, rgb

# An oak barrel: bellied staves, each its own tone with dark seams between them, three iron hoops riveted on, and a
# head of three boards set inside the chime.
OAK = [rgb(c) for c in (0x9b6a3f, 0x8f6038, 0xa87446, 0x93653c)]
SEAM = rgb(0x3d2a1a)
HOOP = rgb(0x4a4f57)
RUST = rgb(0x7a5238)
HEAD = rgb(0x7d5432)
STAVES, TALL = 15, .6
HOOPS = (.07, .3, .53)

barrel = Piece(305)
pick = barrel.random


def girth(y):
    return .245 + .055 * sin(pi * y / TALL)


heights = [0, .12, .22, .3, .38, .48, TALL]
barrel.lathe([(girth(y) - .012, y, SEAM) for y in heights[:-1]] + [(girth(TALL) - .012, TALL - .04, SEAM)], (0, 0, 0), sides=STAVES)

for k in range(STAVES):
    a0 = tau * k / STAVES + .009
    a1 = tau * (k + 1) / STAVES - .009
    angles = (a0, (a0 + a1) / 2, a1)
    tone = barrel.tone(pick.choice(OAK), .06)
    vertices, colors, faces = [], [], []
    for j, y in enumerate(heights):
        r = girth(y)
        for i, a in enumerate(angles):
            bulge = r + (.004 if i == 1 else 0)
            vertices.append(Vector((bulge * cos(a), y, bulge * sin(a))))
            grain = 1 + .05 * sin(y * 61 + k * 3)
            colors.append(lit(tone, (.84 if i != 1 else 1.04) * grain * (.86 + .2 * y / TALL)))
            if j and i:
                faces.append((j * 3 + i - 1, j * 3 + i, (j - 1) * 3 + i, (j - 1) * 3 + i - 1))
    top = len(vertices)
    for a in angles:
        vertices.append(Vector(((girth(TALL) - .024) * cos(a), TALL, (girth(TALL) - .024) * sin(a))))
        colors.append(lit(tone, .74))
    faces.extend(((top - 3, top, top + 1, top - 2), (top - 2, top + 1, top + 2, top - 1)))
    barrel.surface(vertices, faces, colors, smooth=True)

for y in HOOPS:
    r = girth(y)
    color = mix(HOOP, RUST, pick.uniform(.05, .2))
    barrel.band([(r - .002, y - .024, lit(color, .7)), (r + .007, y - .02, color), (r + .007, y + .02, lit(color, 1.1)),
                 (r - .002, y + .024, lit(color, 1.2))], (0, 0, 0), sides=20, smooth=False)
    for k in range(5):
        a = tau * (k + .5 * (y > .2)) / 5
        out = Vector((cos(a), 0, sin(a)))
        barrel.nail(out * (r + .008) + Vector((0, y, 0)), out, .007, lit(HOOP, .8))

# The head, three boards cut to the round, sunk just below the chime.
inside = girth(TALL) - .026
for z0, z1 in ((-inside, -inside / 3), (-inside / 3, inside / 3), (inside / 3, inside)):
    outline = []
    steps = 5
    for s in range(steps + 1):
        z = z0 + .004 + (z1 - z0 - .008) * s / steps
        outline.append((-(inside ** 2 - z * z) ** .5, z))
    for s in range(steps + 1):
        z = z1 - .004 - (z1 - z0 - .008) * s / steps
        outline.append(((inside ** 2 - z * z) ** .5, z))
    barrel.slab(outline, .02, (0, TALL - .02, 0), lit(HEAD, pick.uniform(.92, 1.08)), Matrix.Rotation(pi / 2, 4, "X"), bevel=.004,
                shade=(.95, 1.05))
barrel.nail((.11, TALL - .009, .02), (0, 1, 0), .012, lit(HEAD, .55))

barrel.export()
