from math import cos, pi, sin, tau
from random import Random

from mathutils import Vector

from kit import STAGES, UP, direction, export_models, mix, rgb

ORIGIN = Vector((0, 0, 0))
GOLDEN = pi * (3 - 5 ** .5)
BARK = (rgb("624136"), rgb("aa7561"))
STALK = (rgb("47743b"), rgb("93ad56"))
FOLIAGE = {
    "sweet-cherry": ("serrated", .57, "2b633f", "8db350"),
    "lemon": ("citrus", .53, "21613f", "76a343"),
    "okra": ("palm", 1.04, "2d6a4c", "83af4d"),
    "capsicum": ("oval", .54, "245f38", "80ad49"),
    "chilli": ("narrow", .33, "2a663a", "85a94c"),
    "banana-pepper": ("oval", .47, "3c6b37", "9cb152"),
    "baby-brinjal": ("scalloped", .75, "4e7153", "9dad75"),
    "marble-queen-pothos": ("heart", .87, "285f45", "95b669"),
}
SIZE = {"sweet-cherry": 1.9, "lemon": 1.54, "okra": 1.66, "capsicum": 1.12,
        "chilli": 1.13, "banana-pepper": 1.05, "baby-brinjal": 1.21}
SCALE = {"seedling": 1, "growing": .8, "blooming": 1, "dormant": .72}


def palette(key, look, i):
    shape, width, base, light = FOLIAGE[key]
    dark, bright = rgb(base), rgb(light)
    if look == "autumn":
        dark, bright = map(rgb, (("8c3629", "ef8a49"), ("884d24", "f2b94b"), ("ab5928", "eaaa38"))[i % 3])
    elif look == "chilled":
        dark, bright = (mix(c, rgb("73876b"), .3) for c in (dark, bright))
    elif look == "dormant":
        dark, bright = (mix(c, rgb("a59964"), .37) for c in (dark, bright))
    return shape, width, dark, bright


# Coordinates lie along and across the midrib from the petiole to the tip.
PALM = [(0, 0), (.04, .26), (.25, .32), (.34, .54), (.43, .27),
        (.66, .43), (.79, .35), (.65, .15), (1, 0)]
HEART = [(0, 0), (-.12, .16), (-.11, .32), (.03, .47), (.25, .49),
         (.48, .35), (.69, .21), (1, 0)]


def blade(plant, origin, axis, size, spec, seed):
    shape, aspect, dark, bright = spec
    across = axis.cross(UP).normalized()
    normal = across.cross(axis).normalized()
    if shape in ("palm", "heart"):
        half = PALM if shape == "palm" else HEART
        margin = half + [(x, -y) for x, y in reversed(half[1:-1])]
    else:
        n = 9 if shape in ("serrated", "scalloped") else 6
        half = [(i / n, .48 * sin(pi * (i / n) ** .85) ** (.81 if shape == "citrus" else .65)
                 * (1 - (.17 if shape == "scalloped" else .10) * (i % 2))
                 if shape in ("scalloped", "serrated") else .48 * sin(pi * (i / n) ** .92) ** .82)
                for i in range(1, n)]
        margin = [(0, 0), *half, (1, 0), *((x, -y) for x, y in reversed(half))]
    centre = .36 if shape in ("palm", "heart") else .47
    points, colors = [], []
    rings = (.34, .65, 1) if shape == "heart" else (.47, 1)

    def mark(x, y):
        wave = sin(x * 14 + seed) * cos(y * 19 - seed)
        vein = max(0, 1 - abs(y) * 13)
        color = mix(dark, bright, .29 + .18 * wave + .30 * vein + .10 * sin(seed * 4))
        if shape == "heart":
            cream = sin(19 * y + sin(11 * x + seed) * 1.4 + seed) + .42 * sin(37 * x - 21 * y + seed)
            color = mix(color, rgb("ebe8bd"), max(0, min(.95, (cream + .46) * 1.12)))
        point = origin + size * (x * axis + y * aspect * across)
        point += normal * size * (.15 * sin(pi * x) - .28 * abs(y) + .05 * y * sin(7 * x + seed))
        points.append(point)
        colors.append(color)

    mark(centre, 0)
    for r in rings:
        for x, y in margin:
            mark(centre + (x - centre) * r, y * r)
    n = len(margin)
    faces = []
    for i in range(n):
        j = (i + 1) % n
        faces.append((0, j + 1, i + 1))
        for r in range(1, len(rings)):
            k = 1 + (r - 1) * n
            faces.append((k + i, k + j, k + j + n, k + i + n))
    plant.surface(points, [tuple(reversed(face)) for face in faces], colors)


def twig(plant, start, end, base, tip, colors=STALK, bend=.025, sides=5):
    plant.tube([start, start.lerp(end, .52) + bend * UP, end], [base, (base + tip) * .52, tip], colors, sides)


def flower(plant, at, axis, radius, petal, heart, seed, cup=.34):
    across = axis.cross(Vector((1, 0, 0))).normalized()
    along = axis.cross(across)
    points = [at]
    colors = [rgb(heart)]
    faces = []
    for i in range(5):
        angle = tau * i / 5 + seed
        a = cos(angle) * across + sin(angle) * along
        b = axis.cross(a)
        k = len(points)
        points.extend(at + radius * (u * a + v * b + h * axis) for u, v, h in
                      ((.31, -.32, .10), (.73, -.46, cup), (1, -.16, cup * .74),
                       (1, .16, cup * .75), (.73, .46, cup), (.31, .32, .10), (.59, 0, cup * .62)))
        c = rgb(petal)
        colors.extend([mix(c, colors[0], .30), c, c, c, c, mix(c, colors[0], .3), mix(c, colors[0], .09)])
        faces.extend((k + 6, k + j, k + j + 1) for j in range(5))
        faces.extend(((0, k, k + 6), (0, k + 6, k + 5)))
    plant.surface(points, faces, colors)


def fruit(plant, key, start, outward, size, i):
    stem = start + outward * (.13 * size) + UP * (.026 * size)
    twig(plant, start, stem, .009 * size, .005 * size, bend=.017 * size, sides=4)
    if key == "okra":
        profile, curve, length, sides = [.59, 1, .83, .58, .27, .025], .15, .37, 10
        color, light, radius = "4c852e", "a6c851", .041
        axis = (UP + outward * .46).normalized()
    else:
        axis = (-UP + outward * .14).normalized()
        profile, curve, length, sides, color, light, radius = {
            "capsicum": ([.20, .90, 1, .90, .81, .21], .08, .24, 12, "1e652f", "77ac45", .105),
            "chilli": ([.52, .95, .76, .48, .25, .025], .38, .27, 7, "e3a624", "fff074", .033),
            "banana-pepper": ([.56, 1, .92, .68, .38, .035], .44, .31, 8, "c39740", "fff09b", .055),
            "baby-brinjal": ([.15, .69, .95, 1, .71, .06], .12, .17, 10, "371740", "9960ac", .074),
            "lemon": ([.05, .58, .94, 1, .61, .09], .05, .24, 10, "d7a529", "ffe66d", .087),
            "sweet-cherry": ([.10, .80, 1, .83, .33, .07], .02, .115, 9, "861a34", "e64d57", .054),
        }[key]
    length *= size
    path = [stem + axis * length * t + outward * length * curve * t ** 2 for t in (0, .15, .37, .61, .84, 1)]
    ribs = .15 if key == "okra" else 0
    if key == "capsicum":
        # Four shoulders and four folds at the blossom end.
        ribs = .12
    plant.tube(path, [r * radius * size for r in profile], (rgb(color), rgb(light)), sides, flutes=ribs)
    if key in ("baby-brinjal", "capsicum"):
        for k in range(5):
            blade(plant, stem, direction(k * tau / 5 + i, -.67), radius * size * .85,
                  ("narrow", .37, rgb("47623a"), rgb("839d53")), k)


def sprout(plant, key):
    base = Vector((.012, -.006, .15))
    twig(plant, ORIGIN, base, .012, .005, bend=.014)
    for i in range(2):
        angle = .8 + i * pi
        blade(plant, base, direction(angle, .3), .115,
              ("oval", .55, rgb("598d42"), rgb("a9cb65")), i)
    for i in range(2):
        blade(plant, base + .04 * UP, direction(i * 2.9 + 2.5, .70), .15 - .028 * i,
              ("oval", .55, rgb("598d42"), rgb("a9cb65")), i)


def tree(plant, key, stage, look, rng):
    size = SCALE[stage]
    h = SIZE[key] * size
    cherry = key == "sweet-cherry"
    trunk = [ORIGIN, Vector((.045, -.025, h * .25)),
             Vector((-.03, .03, h * .55)), Vector((.11, .01, h * .82)), Vector((.08, -.045, h))]
    plant.tube(trunk, [size * r for r in (.081, .062, .042, .025, .007)], BARK, 8)
    n = 8 if stage == "blooming" else 6
    for i in range(n):
        d = direction(i * GOLDEN + .7)
        start = trunk[1].lerp(trunk[3], .31 + i * .073)
        reach = (1 - (i / n) ** 1.8 * .48) * (.66 if cherry else .58) * size
        elbow = start + d * reach * .53 + UP * (h * (.09 + .035 * (i % 3)))
        end = start + d * reach + UP * (h * (.16 + .045 * (i % 3)))
        plant.tube([start, elbow, end], [size * x for x in (.037, .023, .007)], BARK)
        for j in range(3):
            a = i * GOLDEN + (j - 1) * .95 + .7
            origin = elbow.lerp(end, .18 + j * .31)
            tip = origin + direction(a, 1.13 if cherry else .69) * (.23 * size)
            twig(plant, origin, tip, .012 * size, .003 * size, BARK, bend=.026 * size)
            if look == "bare":
                twig(plant, tip, tip + direction(a + .64, .89) * .105 * size, .003 * size, .0015 * size, BARK, sides=4)
                continue
            leaves = 1 if cherry and look == "blossom" else 3 if stage == "dormant" else 4
            for k in range(leaves):
                p = origin.lerp(tip, .28 + k * .23)
                heading = a + (k % 2 - .5) * 1.86
                blade(plant, p, direction(heading, rng.uniform(-.31, .57)), (.18 + rng.random() * .12) * size,
                      palette(key, look, i + k), i + j + k)
            if look == "blossom" or (stage == "blooming" and not cherry and look != "fruit"):
                for k in range(2 if cherry else 1 + (i + j) % 2):
                    spot = tip + direction(a + k * 2.8, .30) * .056 * size
                    twig(plant, tip, spot, .004 * size, .002 * size, sides=4)
                    flower(plant, spot, direction(a + k * 1.4, 1.15), (.085 if cherry else .081) * size,
                           "fce6ed" if cherry else "fdf5e6", "df899d" if cherry else "f2b931", i + k)
            if look == "fruit" and (i + j) % 2 == 0:
                fruit(plant, key, origin.lerp(tip, .55), d, size, i)
                if cherry:
                    fruit(plant, key, origin.lerp(tip, .68), direction(a + .78), size * .83, i)


def vegetable(plant, key, stage, look, rng):
    size = SCALE[stage]
    h = SIZE[key] * size
    okra = key == "okra"
    brinjal = key == "baby-brinjal"
    trunk = [Vector((.06 * sin(i * 1.6) * i / 5, .034 * sin(i * 1.1), h * i / 5)) for i in range(6)]
    plant.tube(trunk, [r * size for r in (.032, .029, .026, .018, .012, .004)], STALK)
    for i in range(1, 7 if stage == "blooming" else 6):
        angle = i * GOLDEN + .6
        d = direction(angle)
        t = min(4.8, .86 * i)
        base = trunk[int(t)].lerp(trunk[int(t) + 1], t % 1)
        reach = (.30 if okra else .36 if brinjal else .30) * size * (1 - i * .053)
        tip = base + reach * d + h * (.055 if okra else .19 - .017 * i) * UP
        twig(plant, base, tip, .017 * size, .005 * size, bend=-.013 * size)
        count = 1 if okra else 3 if i < 4 else 2
        for j in range(count):
            origin = base.lerp(tip, .56 + j * .22) if count > 1 else tip
            leaf_dir = direction(angle + (j - (count - 1)) * .79, rng.uniform(-.30, .30))
            length = (.46 if okra else .39 if brinjal else .33) * size * (1 - i * .067) * rng.uniform(.88, 1.16)
            blade(plant, origin, leaf_dir, length, palette(key, look, i), i + j)
        if stage != "blooming" or i in (1, 6):
            continue
        if look == "fruit" and i < 5:
            fruit(plant, key, base if okra else base.lerp(tip, .72), d, size * rng.uniform(.88, 1.08), i)
        else:
            origin = base.lerp(tip, .4) + UP * (.068 * size)
            twig(plant, base.lerp(tip, .3), origin, .006, .003, sides=4)
            flower(plant, origin, direction(angle, .78), size * (.12 if okra else .085 if brinjal else .061),
                   "f6df89" if okra else "b88cda" if brinjal else "faf3df",
                   "8d3d49" if okra else "e6bc43", angle, cup=.51 if okra else .23)
    for i in range(2):
        blade(plant, trunk[-1], direction(i * 2.8 + .38, .5), .15 * size, palette(key, look, i), i)


def pothos(plant, key, stage, look, rng):
    size = SCALE[stage]
    for i in range(3 if stage == "dormant" else 6):
        angle = i * GOLDEN + .52
        d = direction(angle)
        length = rng.uniform(.76, 1.03) * size
        path = [d * (r * length) + UP * (z * size) for r, z in
                ((0, 0), (.16, .22), (.36, .29), (.55, .17), (.68, -.04), (.80, -.24), (.92, -.40))]
        plant.tube(path, [size * r for r in (.017, .016, .013, .010, .008, .006, .004)], STALK, 5)
        for j, p in enumerate(path[1:], 1):
            along = direction(angle + (-1 if j % 2 else 1) * (.77 + rng.random() * .41))
            at = p + along * (.086 * size) + UP * (.018 * size)
            twig(plant, p, at, .007 * size, .004 * size, sides=4)
            blade(plant, at, (along - UP * (j * .10 - .21)).normalized(),
                  (.40 - .018 * j) * size, palette(key, look, i), i * 2.6 + j * 1.49)


def export_species(key, grow, looks=None):
    looks = {"seedling": "", "growing": "", "blooming": "", "dormant": "dormant", **(looks or {})}
    for variant, look in looks.items():
        def build(plant, stage, _, look=look):
            if stage == "seedling":
                sprout(plant, key)
            else:
                grow(plant, key, stage, look, Random(key))
        export_models(build, (variant,))
