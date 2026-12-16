from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, mix, rgb, species

# A cedar pergola on four posts set on stone pads, each post braced to the beams that run along x, rafters with
# curved ends laid across them and slim battens on top. Two climbing roses twine up opposite posts and ramble over
# the top, trailing strands down between the rafters. Their leaves and flowers sway in small sprays, each its own
# `Sway` part that bends about its own foot, so leaves high on the frame stay on it.
WOOD = rgb(0xa2734a)
LIGHT = rgb(0xb08356)
STONE = rgb(0xa39a88)
STEM = rgb(0x55542f)
LEAF = (rgb(0x3f6b35), rgb(0x7aa457))
ROSES = ((rgb(0xe8a0a8), rgb(0xf6c8cc)), (rgb(0xd9727e), rgb(0xeea2aa)))
HEART = (rgb(0xd8b04a), rgb(0xf0d27a))
CORNER, HEIGHT = .72, 2.42

pergola = Piece(367)
pick = pergola.random
ACROSS = Matrix.Rotation(pi / 2, 4, "Y")


# A rafter or beam `length` long and `tall` deep, the underside of each end cut back in a curve.
def cut(length, tall):
    half, top = length / 2, tall / 2
    right = [(half - .14 * (1 - cos(pi * t / 2)), top - .035 - (tall - .035) * sin(pi * t / 2)) for t in (0, .25, .5, .75, 1)]
    return [(half, top)] + right + [(-x, y) for x, y in right[::-1]] + [(-half, top)]


for x, z in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
    at = Vector((x * CORNER, 0, z * CORNER))
    pergola.box((.24, .06, .24), at + Vector((0, .03, 0)), STONE, bevel=.015, skip=("-y",), shade=(.75, 1.05))
    pergola.board((.11, HEIGHT, .11), at + Vector((0, HEIGHT / 2 + .04, 0)), WOOD, bevel=.012, wobble=.004, shade=(.78, 1.04))
    for dx, dz in ((-x, 0), (0, -z)):
        pergola.beam(at + Vector((0, HEIGHT - .3, 0)), at + Vector((dx * .32, HEIGHT + .04, dz * .32)), (.05, .06), LIGHT, wobble=.004)

for z in (-CORNER, CORNER):
    pergola.slab(cut(2.3, .17), .09, (0, HEIGHT + .12, z), WOOD, bevel=.008, shade=(.8, 1.05))
for k in range(7):
    pergola.slab(cut(2.2, .13), .055, (-.9 + k * .3, HEIGHT + .26, 0), LIGHT, ACROSS, bevel=.007, shade=(.82, 1.06))
for k in range(5):
    pergola.board((2.0, .04, .045), (0, HEIGHT + .345, -.72 + k * .36), WOOD, bevel=.008, wobble=.003)
for x in (-.9, .9):
    for z in (-CORNER, CORNER):
        pergola.nail((x, HEIGHT + .3, z + .05 * (1 if z > 0 else -1)), (0, 0, 1 if z > 0 else -1), .01, IRON)


sprays = 0


def leaf(at, spray, spread=.5):
    a = pick.uniform(0, tau)
    pergola.leaf(at, Vector((cos(a) * spread, pick.uniform(-.2, .6), sin(a) * spread)), pick.uniform(.085, .12), *LEAF, part=spray,
                 outline=species.CHERRY, spokes=3, rings=1, width=.9, droop=.25)


def rose(at, spray):
    petal = ROSES[pick.random() < .35]
    facing = Vector((pick.uniform(-.4, .4), 1, pick.uniform(-.4, .4)))
    size = pick.uniform(.03, .042)
    pergola.blob(at, (size, size * .75, size), lit(petal[0], .95), sides=6, rings=2, lumps=.2, part=spray)
    pergola.flower(at + Vector((0, size * .5, 0)), facing, size * 1.4, petal, HEART, part=spray, petals=6, cup=.35, detail=1)


# A rose's cane through `points`, with leaves along it and flowers here and there, in a spray to every stretch of cane
# about as long as the rafters are apart.
def climber(points, leaves, roses):
    global sprays
    points = [Vector(p) for p in points]
    pergola.tube(points, [.013] + [.011] * (len(points) - 2) + [.006], STEM, sides=4, flat=Vector((1, 0, 0)) if abs(points[1].x - points[0].x) < .2
                 else Vector((0, 0, 1)))
    along = []
    for a, b in zip(points, points[1:]):
        along += [a.lerp(b, t / 4) for t in range(4)]
    first = sprays
    sprays += (len(along) + 5) // 6

    def spray(i):
        return f"Sway{first + i // 6 + 1}"

    for k in range(leaves):
        i = int(k * len(along) / leaves)
        at = along[i] + Vector((pick.uniform(-.03, .03), 0, pick.uniform(-.03, .03)))
        leaf(at, spray(i))
        if k % 3 == 0:
            size = pick.uniform(.06, .1)
            pergola.blob(at + Vector((0, .02, 0)), (size, size * .6, size), mix(LEAF[0], LEAF[1], pick.uniform(0, .4)), sides=6, rings=2, lumps=.3)
    for k in range(roses):
        i = int((k + .5) * len(along) / roses)
        rose(along[i] + Vector((pick.uniform(-.04, .04), .01, pick.uniform(-.04, .04))), spray(i))


def spiral(x, z, turns):
    return [(x + cos(turns * tau * k / 11) * .075, .05 + k / 11 * (HEIGHT - .05), z + sin(turns * tau * k / 11) * .075) for k in range(12)]


top = HEIGHT + .38
climber(spiral(-CORNER, CORNER, 1.6) + [(-.55, top - .02, CORNER), (-.2, top, .5), (.1, top, .1), (.3, top + .01, -.3)], 110, 16)
climber(spiral(CORNER, -CORNER, 1.4) + [(.55, top - .02, -CORNER), (.2, top, -.5), (-.2, top + .01, -.2), (-.6, top, .3)], 95, 13)
for k in range(6):
    x, z = -.6 + k * .25 + pick.uniform(0, .08), pick.uniform(-.5, .5)
    climber([(x, top, z), (x + .02, top - .15, z), (x - .01, top - .32 - pick.uniform(0, .1), z + .02)], 8, 1 + k % 2)

pergola.export()
