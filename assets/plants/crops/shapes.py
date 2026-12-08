from math import cos, pi, sin, tau

from kit import UP, direction, mix, rgb
from mathutils import Vector

ORIGIN = Vector((0, 0, 0))
GOLDEN_ANGLE = pi * (3 - 5 ** .5)

OVAL = (.42, .85, 1, .91, .58)
ROUND = (.55, .93, 1, .87, .55)
LANCE = (.55, 1, .8, .54, .27)
HEART = (.68, 1, .88, .55, .27)
LOBED = (.42, .94, .6, 1, .53, .74, .28)
RIPPLED = (.44, .71, .58, .92, .77, 1, .78, .86, .48)
SERRATED = (.39, .75, .65, .96, .78, 1, .69, .71, .32)
STRAP = (1, 1, .86, .64, .43)
NEEDLE = (1, .65)
PETAL = (.39, .73, 1, .85)


def palette(shadow, light):
    return rgb(shadow), rgb(light)


GREEN = palette("305139", "89aa55")
STEM = palette("455d32", "a1b46a")
DRY = palette("6f5038", "c2a46c")
GOLD = palette("dc851f", "ffdf5d")
CREAM = palette("ddd0b5", "fff7df")
PURPLE = palette("5a2a7a", "b57bd6")
PINK = palette("9b4a7a", "e58fbf")
BLUE = palette("3d5fb0", "9bb4ff")
ORANGE = palette("d7701f", "ffb53a")
WOOD = palette("5c4632", "8a7057")


def blade(plant, start, angle, length, width, colors, profile=OVAL, rise=.3,
          arch=.2, cup=.09, ribs=.3, roll=0):
    axis = direction(angle)
    across = direction(angle + pi / 2)
    vertices = [start]
    pigments = [mix(*colors, .39)]
    faces = [(0, 1, 2), (0, 2, 3)]
    for i, half_width in enumerate(profile, 1):
        t = i / (len(profile) + 1)
        ridge = start + axis * (length * t) + UP * (length * (rise * t + arch * sin(pi * t)))
        rim = width * half_width
        fold = width * cup * sin(pi * t)
        vertices.extend((ridge - across * rim + UP * (fold - roll * rim),
                         ridge, ridge + across * rim + UP * (fold + roll * rim)))
        tint = .46 + .29 * t
        pigments.extend((mix(*colors, tint + .09 * sin(i * 2.3 + angle)),
                         mix(*colors, tint + ribs * (.8 + .2 * cos(i * pi))),
                         mix(*colors, tint - .15 + .07 * cos(i * 2.8 + angle))))
        if i > 1:
            a = 1 + (i - 2) * 3
            faces.extend(((a, a + 3, a + 4, a + 1), (a + 1, a + 4, a + 5, a + 2)))
    tip = len(vertices)
    vertices.append(start + length * (axis + rise * UP))
    pigments.append(mix(*colors, .83))
    faces.extend(((tip - 3, tip, tip - 2), (tip - 2, tip, tip - 1)))
    plant.surface(vertices, faces, pigments)
    return vertices[-1]


def stem(plant, points, radius, colors=STEM, tip=.34, sides=5):
    radii = [radius * (1 + (tip - 1) * i / (len(points) - 1)) for i in range(len(points))]
    plant.tube(points, radii, colors, sides=sides)


def shoot(plant, start, angle, reach, height, radius, colors=STEM):
    outward = direction(angle)
    tip = start + reach * outward + height * UP
    stem(plant, (start, start + reach * .34 * outward + height * .61 * UP, tip), radius, colors)
    return tip


def pod(plant, start, end, width, colors, profile=(.55, 1, .83, .32),
        bend=0, sides=8, flutes=0):
    axis = end - start
    across = direction(0) if abs(axis.normalized().z) > .96 else axis.cross(UP).normalized()
    path = [start]
    for i in range(1, len(profile) + 1):
        t = i / (len(profile) + 1)
        path.append(start + t * axis + bend * sin(pi * t) * across)
    path.append(end)
    plant.tube(path, [width * v for v in (.08, *profile, .06)], colors, sides=sides, flutes=flutes)


def bloom(plant, center, size, petal=GOLD, heart=GOLD, count=5, rise=.13, phase=0,
          profile=PETAL, width=.32):
    for i in range(count):
        angle = phase + i * tau / count
        blade(plant, center + direction(angle) * (.075 * size), angle, size, size * width,
              petal, profile, rise, arch=.16, cup=.24, ribs=.08)
    pod(plant, center - UP * (.15 * size), center + UP * (.3 * size), size * .27, heart, (.8, 1), sides=7)


def sprout(plant, colors, profile=OVAL):
    tip = shoot(plant, ORIGIN, .4, .012, .13, .011)
    for angle in (.5, .5 + pi):
        blade(plant, tip, angle, .085, .028, palette("629249", "b1ce6d"), ROUND, .06)
    blade(plant, tip, 2.25, .068, .026, colors, profile, .82)
    blade(plant, tip, 4.85, .045, .018, colors, profile, .64)


def dried(plant, count, height, spread, profile=LANCE):
    for i in range(count):
        angle = i * GOLDEN_ANGLE
        tip = shoot(plant, ORIGIN, angle, spread * (.7 + .15 * cos(i)), height * (.7 + .23 * sin(i)), .011, DRY)
        blade(plant, tip, angle + .2, spread * .7, spread * .23, DRY, profile, -.36,
              arch=.26, cup=.32, roll=.13 * sin(i))


def tendril(plant, root, angle, radius, colors=STEM):
    outward = direction(angle)
    sideways = direction(angle + pi / 2)
    path = [root]
    for i in range(9):
        t = i / 8
        a = -.5 * pi + tau * 1.14 * t
        path.append(root + radius * (outward * (1.8 + cos(a)) +
                                     UP * (1 + sin(a)) + sideways * (.55 * t)))
    stem(plant, path, radius * .1, colors, sides=4)


SCALE = {"seedling": .3, "growing": .75, "blooming": 1, "dormant": .6}
RIPE = palette("9b1f14", "ef4a2c")
UNRIPE = palette("3f7a32", "9ccf5a")


def lathe(plant, center, radius, height, colors, sides=6, flutes=0, steps=3):
    path = [center + UP * (height * (i / steps - .5)) for i in range(steps + 1)]
    radii = [radius * max(.05, sin(pi * i / steps) ** .6) for i in range(steps + 1)]
    plant.tube(path, radii, colors, sides=sides, flutes=flutes)


def cluster(plant, center, count, radius, colors, spread=.03, sides=6, steps=3):
    for i in range(count):
        offset = direction(i * GOLDEN_ANGLE) * (spread * (i + 1) / count)
        lathe(plant, center + offset, radius, 2 * radius, colors, sides=sides, steps=steps)


def rosette(plant, count, length, width, colors, profile=OVAL, lift=.3, arch=.25, cup=.1, ribs=.3):
    for i in range(count):
        t = i / max(count - 1, 1)
        blade(plant, ORIGIN, i * GOLDEN_ANGLE, length * (1 - .2 * t), width * (1 - .15 * t),
              colors, profile, .05 + lift * t, arch, cup, ribs)


def pinnate(plant, base, angle, length, leaflets, colors, profile=OVAL, width=.1, droop=.1):
    axis = direction(angle)

    def point(t):
        return base + axis * (length * t) + UP * (length * (.2 * sin(pi * t) - droop * t))

    stem(plant, [point(i / 4) for i in range(5)], width * .12)
    for i in range(1, leaflets + 1):
        t = i / (leaflets + 1)
        size = length * .5 * (1 - .4 * t)
        for side in (-1, 1):
            blade(plant, point(t), angle + side * .9, size, width * (1 - .3 * t), colors, profile, .2, .1, .05)
    blade(plant, point(1), angle, length * .4, width * .7, colors, profile, .15, .1, .05)


def truss(plant, base, angle, reach, fruits, radius, colors, fruit_colors, drop=.12):
    axis = direction(angle)
    end = base + axis * reach - UP * drop
    stem(plant, [base, base + axis * reach * .5 + UP * reach * .1, end], .006, colors)
    cluster(plant, end, fruits, radius, fruit_colors, spread=radius * 2.2)


def run_crop(build, variants=None):
    from kit import STAGES, export_models

    export_models(build, STAGES if variants is None else (*STAGES, *variants))
