from math import atan2, cos, pi, radians, sin, tau
from random import Random

from mathutils import Matrix, Vector

from kit import UP, mix, rgb

DOWN = Vector((0, 0, -1))


def clamp(x, low=0., high=1.):
    return max(low, min(high, x))


def wash(p, scale=1.):
    return (sin(17.3 * p.x * scale + 7.1 * p.z * scale) * sin(13.7 * p.y * scale - 9.3 * p.z * scale)
            + .6 * sin(5.3 * p.x * scale + 6.1 * p.y * scale + 4.7 * p.z * scale)) / 1.6


def lift(color, amount):
    return tuple(clamp(c * (1 + amount)) for c in color)


def frame(forward, hint=UP):
    f = forward.normalized()
    side = f.cross(hint)
    if side.length < 1e-4:
        side = f.cross(Vector((1, 0, 0)))
    side.normalize()
    return f, side, side.cross(f)


def heading(yaw, pitch):
    return Vector((cos(yaw) * cos(pitch), sin(yaw) * cos(pitch), sin(pitch)))


def outward(p):
    flat = Vector((p.x, p.y, 0))
    return flat.normalized() if flat.length > 1e-4 else Vector((1, 0, 0))


# Half a leaf's margin, as radii from the petiole at angles from the midrib out to `points[-1]` degrees.
class Outline:

    def __init__(self, *points):
        self.points = [(radians(a), r) for a, r in points]
        self.reach = self.points[-1][0]

    def __call__(self, angle):
        angle = abs(angle)
        for (a0, r0), (a1, r1) in zip(self.points, self.points[1:]):
            if angle <= a1:
                t = (angle - a0) / (a1 - a0)
                return r0 + (r1 - r0) * (1 - cos(pi * t)) / 2
        return self.points[-1][1]


PEPPER = Outline((0, 1), (4, .93), (10, .8), (20, .62), (35, .45), (55, .31), (80, .18), (100, .06))
CITRUS = Outline((0, 1), (6, .88), (18, .6), (36, .38), (60, .22), (85, .1), (100, .03))
CHERRY = Outline((0, 1), (6, .87), (17, .62), (34, .42), (58, .27), (85, .14), (105, .04))
BROAD = Outline((0, 1), (12, .83), (28, .66), (48, .56), (72, .48), (98, .36), (125, .2), (145, .06))
HEART = Outline((0, 1), (8, .8), (22, .58), (48, .46), (80, .42), (115, .4), (145, .34), (165, .22), (175, .1))
PALMATE = Outline((0, 1), (10, .82), (22, .6), (36, .82), (50, .56), (66, .7), (84, .48), (102, .52), (122, .34),
                  (140, .16))
PETAL = Outline((0, 1), (14, .9), (32, .68), (55, .38), (80, .12))
ROUND_PETAL = Outline((0, 1), (20, .95), (40, .82), (62, .55), (85, .18))
SEPAL = Outline((0, 1), (10, .55), (30, .3), (60, .12))
COTYLEDON = Outline((0, 1), (14, .9), (32, .68), (60, .42), (90, .16))


class Sculptor:
    def __init__(self, plant, seed):
        self.plant = plant
        self.rng = Random(seed)

    def jitter(self, amount):
        return self.rng.uniform(-amount, amount)

    def leaf(self, base, forward, length, outline, paint, *, width=1., spokes=10, rings=4, fold=.16, arch=.1,
             droop=.18, twist=0., roll=0., wave=0., serrate=0., hint=UP, part="leaf", finish="matte"):
        f, side, normal = frame(forward, hint)
        if roll:
            spin = Matrix.Rotation(roll, 3, f)
            side, normal = spin @ side, spin @ normal
        verts, colors = [], []

        def place(x, y, u, a):
            z = fold * abs(x) + arch * sin(pi * clamp(y)) - droop * y * abs(y) + wave * sin(11 * y + 7 * x) * abs(x)
            if twist:
                c, s = cos(twist * y), sin(twist * y)
                x, z = x * c - z * s, x * s + z * c
            p = base + length * (x * side + y * f + z * normal)
            verts.append(p)
            colors.append(paint(u, a, p))

        place(0, 0, 0, 0)
        for k in range(1, rings + 1):
            u = k / rings
            for j in range(spokes + 1):
                a = 2 * j / spokes - 1
                r = outline(a * outline.reach) * u
                if serrate and k == rings and j % 2:
                    r *= 1 - serrate
                angle = a * outline.reach
                place(r * sin(angle) * width, r * cos(angle), u, a)
        n = spokes + 1
        faces = [(0, 1 + j, 2 + j) for j in range(spokes)]
        for k in range(rings - 1):
            b = 1 + k * n
            faces.extend((b + j, b + n + j, b + n + j + 1, b + j + 1) for j in range(spokes))
        self.plant.surface(verts, faces, colors, part, finish)
        return base + length * f

    # A smooth closed body along `path`; the first and last points become pointed tips when `caps` says so.
    def body(self, path, radii, paint, *, sides=10, lobes=0, depth=0., twist=0., part="fruit", finish="gloss",
             caps=(True, True)):
        points = [Vector(p) for p in path]
        tangent = (points[1] - points[0]).normalized()
        normal = frame(tangent)[1]
        verts, colors, faces, rings = [], [], [], []
        for k, (point, radius) in enumerate(zip(points, radii)):
            ahead = points[min(k + 1, len(points) - 1)] - points[max(0, k - 1)]
            tangent = ahead.normalized()
            normal = (normal - tangent * normal.dot(tangent)).normalized()
            binormal = tangent.cross(normal)
            t = k / (len(points) - 1)
            if (k == 0 and caps[0]) or (k == len(points) - 1 and caps[1]):
                rings.append([len(verts)])
                verts.append(point)
                colors.append(paint(t, 0, point))
                continue
            ring = []
            for i in range(sides):
                angle = tau * i / sides + twist * t
                r = radius * (1 + depth * cos(lobes * angle)) if lobes else radius
                p = point + r * (cos(angle) * normal + sin(angle) * binormal)
                ring.append(len(verts))
                verts.append(p)
                colors.append(paint(t, angle, p))
            rings.append(ring)
        for a, b in zip(rings, rings[1:]):
            if len(a) == 1:
                faces.extend((a[0], b[(i + 1) % sides], b[i]) for i in range(sides))
            elif len(b) == 1:
                faces.extend((a[i], a[(i + 1) % sides], b[0]) for i in range(sides))
            else:
                faces.extend((a[i], a[(i + 1) % sides], b[(i + 1) % sides], b[i]) for i in range(sides))
        if len(rings[0]) > 1:
            faces.append(tuple(reversed(rings[0])))
        if len(rings[-1]) > 1:
            faces.append(tuple(rings[-1]))
        self.plant.surface(verts, faces, colors, part, finish)

    # A leaf stalk too thin to need a tube: one flat strip facing up.
    def ribbon(self, start, end, width, palette):
        side = frame(end - start)[1] * width / 2
        self.plant.surface([start - side, start + side, end + side, end - side], [(0, 1, 2, 3)],
                           [palette[0], palette[0], palette[1], palette[1]])

    def stem(self, path, r0, r1, palette, sides=5, part="plant", finish="matte"):
        n = len(path)
        radii = [r0 + (r1 - r0) * (k / (n - 1)) ** .8 for k in range(n)]
        self.plant.tube(path, radii, palette, sides, part=part, finish=finish)

    def orb(self, center, axis, radius, paint, *, length=None, sides=8, rings=5, part="fruit", finish="gloss",
            shape=None):
        axis = axis.normalized()
        length = length or 2 * radius
        start = center - axis * length / 2
        path, radii = [], []
        for k in range(rings + 1):
            t = k / rings
            path.append(start + axis * length * t)
            radii.append(radius * (shape(t) if shape else sin(pi * t)))
        self.body(path, radii, paint, sides=sides, part=part, finish=finish)

    def flower(self, center, facing, radius, petal, heart, *, petals=5, cup=.3, outline=PETAL, width=.62,
               ruffle=0., hint=None, detail=2):
        spokes = 4 if detail > 1 else 3
        f, side, normal = frame(facing, hint or (UP if abs(facing.normalized().z) < .9 else Vector((1, 0, 0))))
        spin = self.rng.uniform(0, tau)
        for i in range(petals):
            angle = spin + tau * i / petals
            spoke = cos(angle) * side + sin(angle) * normal
            forward = (spoke * (1 - cup) + f * cup).normalized()
            self.leaf(center, forward, radius, outline,
                      lambda u, a, p: mix(petal[0], petal[1], clamp(.15 + u * .9 + .08 * wash(p, 9))),
                      width=width, spokes=spokes, rings=detail, fold=-.04, arch=.12 + ruffle, droop=-.06, hint=f,
                      part="flower", finish="matte")
        self.orb(center + f * radius * .08, f, radius * .26, lambda t, a, p: mix(heart[0], heart[1], t),
                 length=radius * .34, sides=6 if detail > 1 else 4, rings=3 if detail > 1 else 2, part="flower",
                 finish="matte")

    def bud(self, center, axis, radius, colors):
        self.orb(center, axis, radius, lambda t, a, p: mix(colors[0], colors[1], t), length=radius * 2.4, sides=5,
                 rings=3, part="flower", finish="matte", shape=lambda t: sin(pi * t) ** .8 * (1 - .35 * t))


def bend(start, direction, length, steps, pull=Vector((0, 0, 0)), rng=None, wobble=0.):
    points, d = [Vector(start)], direction.normalized()
    for _ in range(steps):
        d = (d + pull / steps + (Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * wobble
                                  if rng else Vector())).normalized()
        points.append(points[-1] + d * length / steps)
    return points


def leaf_paint(sculptor, dark, light, *, rib=None, tip=None, base_shift=.3, variance=.07):
    shift = sculptor.jitter(variance)
    hue = sculptor.jitter(.5)

    def paint(u, a, p):
        c = mix(dark, light, clamp(base_shift + .6 * u ** 1.15 + .1 * wash(p, 4) + .06 * hue))
        if tip:
            c = mix(c, tip, clamp((u - .55) * 1.6) * .6)
        if rib and abs(a) < .11:
            c = mix(c, rib, .55 * (1 - .4 * u))
        return lift(c, shift)
    return paint


# Darkens what sits deep inside the plant's mass and low down, the way light falls off in a real canopy.
def occlude(plant, strength=.22, floor=.82):
    if not plant.vertices:
        return
    top = max(v.z for v in plant.vertices)
    reach = max(Vector((v.x, v.y)).length for v in plant.vertices) or 1
    centre = Vector((0, 0, top * .58))
    for i, (v, c) in enumerate(zip(plant.vertices, plant.pigments)):
        d = Vector(((v.x - centre.x) / reach, (v.y - centre.y) / reach, (v.z - centre.z) / (top * .55 or 1))).length
        light = clamp(1 - strength * (1 - clamp(d)) ** 1.4) * (floor + (1 - floor) * clamp(v.z / (top * .5 or 1)))
        plant.pigments[i] = tuple(clamp(x * light) for x in c)


# Turns each leaf and petal to face out of the plant and bends its normals toward the outside of the plant's mass, so
# foliage shades as one soft volume, the way painted foliage does, instead of as a heap of flat cards.
def soften(plant, amount=.75):
    top = max(v.z for v in plant.vertices) or 1
    bottom = min(v.z for v in plant.vertices)
    reach = max(Vector((v.x, v.y)).length for v in plant.vertices) or 1
    middle = (top + bottom) / 2
    half = max((top - bottom) / 2, .05)

    def outside(p):
        return Vector((p.x / reach ** 2, p.y / reach ** 2, (p.z - middle) / half ** 2 + .6 / half)).normalized()

    summed = {}
    for i, (face, coat) in enumerate(zip(plant.faces, plant.coats)):
        if not coat.startswith(("leaf", "flower")):
            continue
        a, b, c = (plant.vertices[j] for j in face[:3])
        n = (b - a).cross(c - a)
        if n.length < 1e-12:
            continue
        centre = sum((plant.vertices[j] for j in face), Vector()) / len(face)
        if n.dot(outside(centre)) < 0:
            plant.faces[i] = tuple(reversed(face))
            n = -n
        for j in face:
            summed[j] = summed.get(j, Vector()) + n.normalized()
    plant.normals = {j: tuple((n.normalized() * (1 - amount) + outside(plant.vertices[j]) * amount).normalized())
                     for j, n in summed.items()}


def fit(plant, height):
    top = max(v.z for v in plant.vertices)
    scale = height / top
    plant.vertices = [v * scale for v in plant.vertices]


def seedling(s, outline, leaf_colors, stem_colors, *, pairs=2, width=1., spokes=8, size=.15, finish="waxy"):
    top = Vector((s.jitter(.01), s.jitter(.01), .2))
    path = bend(Vector((0, 0, 0)), Vector((0, 0, 1)), .2, 4, rng=s.rng, wobble=.04)
    path[-1] = top
    s.stem(path, .012, .007, stem_colors, sides=5)
    yaw = s.rng.uniform(0, tau)
    for side in (0, pi):
        s.leaf(top - Vector((0, 0, .03)), heading(yaw + side, radians(20)), .1, COTYLEDON,
               leaf_paint(s, rgb("5f9440"), rgb("a8cc66")), width=.9, spokes=6, rings=3, fold=.1, droop=.12)
    for k in range(pairs):
        for side in (0, pi):
            s.leaf(top + Vector((0, 0, .012 * k)), heading(yaw + pi / 2 + side + k * .9, radians(40 + 14 * k)),
                   size * (1 - .3 * k), outline, leaf_paint(s, *leaf_colors), width=width, spokes=spokes, rings=3,
                   fold=.2, droop=.14, finish=finish)


def splay(parent, yaw, angle):
    f, side, normal = frame(parent)
    spoke = cos(yaw) * side + sin(yaw) * normal
    return (f * cos(angle) + spoke * sin(angle)).normalized()


# A forking stem like a pepper's: draws each shoot and returns them all as (points, level).
def fork_bush(s, *, lengths, kids, angles, radius, stem_colors, lift=.3, steps=(3, 4, 3)):
    shoots = []

    def grow(start, direction, level):
        path = bend(start, direction, lengths[level] * (1 + s.jitter(.15)), steps[level],
                    pull=Vector((0, 0, lift)), rng=s.rng, wobble=.07)
        r = radius * .62 ** level
        s.stem(path, r, r * .75, stem_colors, sides=(6, 5, 4)[min(level, 2)])
        shoots.append((path, level))
        if level == len(kids):
            return
        yaw = s.rng.uniform(0, tau)
        count = kids[level]
        for i in range(count):
            child = splay(path[-1] - path[-2], yaw + tau * i / count + s.jitter(.35), angles[level] * (1 + s.jitter(.2)))
            child.z = max(child.z, .15)
            grow(path[-1], child, level + 1)

    grow(Vector((0, 0, 0)), Vector((s.jitter(.08), s.jitter(.08), 1)), 0)
    return shoots


FADED = rgb("a39a5c")
DRIED = rgb("8a6a3c")


# A pepper or brinjal plant: a forked stem with alternate leaves, flowers nodding at the forks and fruit hanging below
# the leaves. `fruit(sculptor, node, ripe)` draws one fruit hanging from a node. `lengths` are the stem's and each
# level of shoots', and `rise` tilts the leaves up, in degrees.
def solanum(plant, stage, look, *, seed, height, outline, leaf_size, leaf_width, dark, light, rib, stem_colors,
            fruit, fruit_count, flower, finish="waxy", wave=0., spokes=8, kids=(4, 2), droop=.32, angle=34,
            per_node=2, rings=2, apart=1.1, fruit_reach=.55, lengths=(.07, .3, .16), rise=0):
    s = Sculptor(plant, seed)
    if stage == "seedling":
        seedling(s, outline, (dark, light), stem_colors, width=leaf_width, finish=finish, spokes=spokes)
        soften(plant)
        fit(plant, .4)
        return
    dormant = stage == "dormant"
    levels = kids if stage == "blooming" else kids[:1]
    grown = 1 if stage == "blooming" else .8
    shoots = fork_bush(s, lengths=(lengths[0], lengths[1] * grown, lengths[2]), kids=levels,
                       angles=(radians(angle), radians(30)), radius=.015, stem_colors=stem_colors, lift=.2)
    deepest = len(levels)
    nodes = []
    for path, level in shoots:
        for k in range(1, len(path)):
            nodes.append((path[k], path[k] - path[k - 1], level, k == len(path) - 1, k))
    if dormant:
        dark, light = mix(dark, FADED, .45), mix(light, FADED, .5)
    tip = mix(light, rgb("cfe27e"), .45)
    turn = s.rng.uniform(0, tau)
    for p, d, level, end, _ in nodes:
        if level == 0 and not end:
            continue
        young = level == deepest
        for i in range(per_node + (1 if end else 0) + (1 if end and young else 0)):
            if dormant and s.rng.random() < .4:
                continue
            turn += 2.4
            yaw = turn + s.jitter(.3)
            facing = Vector((cos(yaw), sin(yaw), 0)).dot(outward(p))
            if facing < -.3 and not end:
                if facing < -.65 and stage == "blooming":
                    continue
                yaw += pi * .6
            size = leaf_size * (.72 if young and end else 1) * (1 + s.jitter(.18)) * (.85 if dormant else 1)
            pitch = radians((38 if young and end else -4 + 10 * p.z) + rise) + s.jitter(.3)
            pitch -= radians(25) if dormant else 0
            withered = dormant and s.rng.random() < .25
            colors = (DRIED, rgb("b89a5c")) if withered else (dark, light)
            base = p + d.normalized() * s.jitter(.02)
            stalk = heading(yaw, pitch + .45) * size * .16
            s.ribbon(base, base + stalk, .008, stem_colors)
            s.leaf(base + stalk, heading(yaw, pitch), size, outline,
                   leaf_paint(s, *colors, rib=rib, tip=None if dormant else tip),
                   width=leaf_width, spokes=spokes, rings=rings, fold=.22, droop=droop + (.3 if dormant else 0),
                   wave=wave, twist=s.jitter(.5), roll=s.jitter(.3), finish="matte" if withered else finish)
    forks = [n for n in nodes if n[3] and 0 < n[2]]
    s.rng.shuffle(forks)
    if stage == "blooming":
        for p, d, level, end, _ in forks[:max(3, len(forks) // 2)]:
            facing = (DOWN * .6 + outward(p) * .5).normalized()
            s.flower(p + DOWN * .02, facing, .03, flower[0], flower[1], cup=.25, detail=1)
    if look == "fruit":
        for i, p in enumerate(spaced(s, [n[0] for n in nodes if n[2] >= 1 and not n[3]], fruit_count, apart)):
            anchor = p + outward(p) * leaf_size * fruit_reach + DOWN * leaf_size * .2
            s.stem(bend(p, (anchor - p), (anchor - p).length, 2, pull=DOWN * .3), .006, .005, stem_colors, sides=4)
            fruit(s, anchor, 1 if i % 3 else .5)
    occlude(plant)
    soften(plant)
    fit(plant, height)


# Up to `count` of the outermost points, spread round the plant so no two hang on the same side.
def spaced(s, points, count, apart=1.1):
    chosen = []
    for p in sorted(points, key=lambda p: -Vector((p.x, p.y)).length - s.jitter(.04)):
        yaw = atan2(p.y, p.x)
        if all(abs((yaw - other + pi) % tau - pi) > apart for other, _ in chosen):
            chosen.append((yaw, p))
        if len(chosen) == count:
            break
    return [p for _, p in chosen]


def calyx(s, top, axis, size, colors, sepals=5, spread=.55, stalk=.5, width=.9):
    f = axis.normalized()
    for i in range(sepals):
        spoke = splay(f, tau * i / sepals + s.jitter(.3), radians(70))
        s.leaf(top, (spoke * (1 - spread) + f * spread).normalized(), size, SEPAL,
               leaf_paint(s, *colors, variance=.04), width=width, spokes=4, rings=1, fold=.05, droop=-.1, hint=-f,
               part="calyx", finish="matte")
    s.stem([top - f * size * .1, top - f * size * stalk * .6 + outward(top) * size * .2, top - f * size * stalk],
           size * .16, size * .12, colors, sides=4, part="calyx")


def hang(s, node, size, sway=.7):
    return (DOWN + outward(node) * sway + Vector((s.jitter(.2), s.jitter(.2), 0))).normalized()


# A pepper hanging from a node: `profile` is (t, radius) down its length, and `curl` bows it.
def pepper(skin, ripe_skin, size, *, profile, lobes=0, depth=0., curl=0., sides=10, stalk=.35, finish="gloss",
           cap=((rgb("3f6a2c"), rgb("6f9a45")), .16, .55, .9)):
    def draw(s, node, ripe):
        axis = hang(s, node, size)
        length = size * (1 + s.jitter(.12))
        top = node + axis * length * stalk
        bow = outward(node) * curl * length
        path, radii = [], []
        for t, r in profile:
            path.append(top + axis * length * t + bow * sin(pi * t * .9) ** 1.5 - bow * t * .2)
            radii.append(r * length)
        colors = skin if ripe > .9 else ripe_skin

        def paint(t, angle, p):
            rib = cos(lobes * angle) if lobes else 0
            sheen = clamp(.42 + .22 * rib + .2 * sin(angle + 1.1) + .08 * wash(p, 14))
            return mix(colors[0], colors[1], sheen)

        s.body(path, radii, paint, sides=sides, lobes=lobes, depth=depth, finish=finish)
        colors, reach, spread, width = cap
        calyx(s, top + axis * length * .02, -axis, length * reach, colors, spread=spread, width=width,
              stalk=stalk / reach)
    return draw


# A small tree: a trunk splitting into scaffold limbs, each forking into shoots. Returns every node along the shoots
# as (point, direction, level, leafy), and the shoots' ends, where a crown's clusters sit.
def tree(s, *, trunk, scaffolds, forks, spread, radius, bark, twigs=0, lift=.35):
    nodes, ends = [], []
    lean = Vector((s.jitter(.1), s.jitter(.1), 1))
    stem = bend(Vector((0, 0, 0)), lean, trunk, 4, rng=s.rng, wobble=.05)
    s.stem(stem, radius, radius * .7, bark, sides=7)
    yaw = s.rng.uniform(0, tau)

    def limb(start, direction, length, r, level):
        path = bend(start, direction, length, 3 if level < 2 else 2, pull=Vector((0, 0, lift)), rng=s.rng, wobble=.12)
        s.stem(path, r, r * .65, bark, sides=(6, 4, 3)[min(level, 2)])
        for k in range(1, len(path)):
            nodes.append((path[k], path[k] - path[k - 1], level, level >= 1 or k == len(path) - 1))
        ends.append((path[-1], path[-1] - path[-2], level))
        branches = forks[level] if level < len(forks) else (twigs if level == len(forks) else 0)
        turn = s.rng.uniform(0, tau)
        for i in range(branches):
            child = splay(path[-1] - path[-2], turn + tau * i / branches + s.jitter(.5), radians(34) + s.jitter(.25))
            child.z = max(child.z, .1)
            limb(path[-1] - (path[-1] - path[-2]) * s.rng.uniform(0, .5), child, length * .66 * (1 + s.jitter(.2)),
                 r * .62, level + 1)

    for i in range(scaffolds):
        direction = heading(yaw + tau * i / scaffolds + s.jitter(.4), radians(52) + s.jitter(.2))
        limb(stem[-1], direction, spread, radius * .7, 0)
    return nodes, ends


# A ball of leaves round a shoot's end, the lumps a small tree's crown is built from.
def cluster(s, centre, count, size, outline, colors, *, spokes=8, rings=2, width=1., droop=.2, finish="waxy",
            rib=None, tip=None, serrate=0., lean=Vector((0, 0, 0))):
    turn = s.rng.uniform(0, tau)
    for i in range(count):
        z = 1 - 1.3 * (i + .5) / count
        turn += 2.4
        r = max(0., 1 - z * z) ** .5
        direction = (Vector((cos(turn) * r, sin(turn) * r, z)) + lean).normalized()
        colors_now = colors(s) if callable(colors) else colors
        base = centre + direction * size * .25
        s.leaf(base, direction, size * (1 + s.jitter(.18)), outline,
               leaf_paint(s, *colors_now, rib=rib, tip=tip), width=width, spokes=spokes, rings=rings, fold=.18,
               droop=droop, twist=s.jitter(.4), roll=s.jitter(.5), serrate=serrate, finish=finish)


def okra(plant, stage, look, *, seed, height):
    s = Sculptor(plant, seed)
    dark, light, rib = rgb("2f5a2a"), rgb("7fae4c"), rgb("a8c873")
    stem_colors = (rgb("5a4a2e"), rgb("8a9a50"))
    if stage == "seedling":
        seedling(s, PALMATE, (dark, light), stem_colors, spokes=14, size=.13, finish="matte")
        soften(plant)
        fit(plant, .4)
        return
    dormant = stage == "dormant"
    if dormant:
        dark, light = mix(dark, FADED, .5), mix(light, FADED, .55)
    tall = {"growing": 1.05, "blooming": 1.05, "dormant": .62}[stage]
    stem = bend(Vector((0, 0, 0)), Vector((s.jitter(.05), s.jitter(.05), 1)), tall, 7, rng=s.rng, wobble=.04)
    s.stem(stem, .022, .009, stem_colors, sides=7)
    count = {"growing": 14, "blooming": 19, "dormant": 11}[stage]
    turn = s.rng.uniform(0, tau)
    axils = []
    for i in range(count):
        t = .12 + .88 * (i / (count - 1)) ** .85
        k = min(int(t * (len(stem) - 1)), len(stem) - 2)
        f = t * (len(stem) - 1) - k
        p = stem[k].lerp(stem[k + 1], f)
        turn += 2.4
        young = 1 - t
        size = (.095 + .12 * young ** .7) * (1 + s.jitter(.12))
        petiole = heading(turn, radians(50 - 25 * young + (-35 if dormant else 0))) * size * (.5 + .5 * young)
        s.stem(bend(p, petiole, petiole.length, 3, pull=DOWN * .4), .005, .0035, stem_colors, sides=3)
        withered = dormant and i < 3
        blade = (DRIED, rgb("b0945a")) if withered else (dark, light)
        s.leaf(p + petiole, heading(turn, radians(5 + 25 * t) - (.5 if dormant else 0)), size, PALMATE,
               leaf_paint(s, *blade, rib=rib, tip=mix(light, rgb("c6dc80"), .5)), width=1.05, spokes=20, rings=3,
               fold=.14, droop=.2 + (.35 if dormant else 0), arch=.14, twist=s.jitter(.3), roll=s.jitter(.25))
        axils.append((p, turn, t))
    top = stem[-1]
    for i in range(4):
        s.leaf(top, heading(turn + i * 1.6, radians(65)), .05 + .012 * i, PALMATE,
               leaf_paint(s, mix(dark, light, .4), rgb("b8d478")), width=1., spokes=10, rings=2, fold=.3, droop=0)
    upper = [a for a in axils if .4 < a[2] < .95]
    if stage == "blooming":
        for p, turn, t in upper[-4::2]:
            s.flower(p + heading(turn + .6, 0) * .07, heading(turn + .6, radians(35)), .06,
                     (rgb("efe08a"), rgb("fbf3c0")), (rgb("6a1a28"), rgb("9a2a3a")), cup=.45, outline=ROUND_PETAL,
                     width=.95)
    if look == "fruit" or dormant:
        pods = upper[::2] + upper[1::4] if not dormant else upper[:2]
        for p, turn, t in pods:
            side = heading(turn + .9, 0)
            base = p + side * .045
            axis = (UP * 1.6 + side).normalized()
            length = .14 * (1 + s.jitter(.15))
            path = [base + axis * length * u + side * .012 * sin(pi * u) for u in (0, .06, .3, .7, .92, 1)]
            radii = [0, .013, .016, .013, .006, 0]
            colors = (rgb("8a7040"), rgb("b89a60")) if dormant else (rgb("78b040"), rgb("cfe68a"))
            s.body(path, radii, lambda t, a, q, c=colors: mix(c[0], c[1], clamp(.45 + .35 * cos(5 * a) + .15 * t)),
                   sides=10, lobes=5, depth=.16, finish="matte")
            calyx(s, base, -axis, .014, (rgb("3f6a2c"), rgb("6f9a45")), stalk=.8)
    occlude(plant, strength=.3)
    soften(plant)
    fit(plant, height)


def citrus_paint(skin):
    def paint(t, a, p):
        return mix(skin[0], skin[1], clamp(.4 + .3 * sin(a + 1.1) + .2 * sin(pi * t) + .05 * wash(p, 12)))
    return paint


def lemon_tree(plant, stage, look, *, seed, height):
    s = Sculptor(plant, seed)
    dark, light = rgb("1f4d24"), rgb("5a9a3c")
    bark = (rgb("5a4a38"), rgb("8a7458"))
    tip = rgb("9ccb5c")
    if stage == "seedling":
        seedling(s, CITRUS, (dark, light), (rgb("4a5a30"), rgb("6f8a45")), size=.13)
        soften(plant)
        fit(plant, .42)
        return
    dormant = stage == "dormant"
    if dormant:
        dark, light = mix(dark, FADED, .3), mix(light, FADED, .4)
    grown = stage == "blooming"
    nodes, ends = tree(s, trunk=.22, scaffolds=4 if grown else 3, forks=(2,) if grown else (1,), spread=.26,
                       radius=.03, bark=bark, lift=.3)
    for p, d, level in ends:
        count = (7 if level else 6) if not dormant else (5 if level else 3)
        cluster(s, p, count, .13 if dormant else .14, CITRUS, (dark, light), width=.9, droop=.25, tip=tip,
                rib=rgb("6f9a4a"),
                lean=Vector((0, 0, .25)))
    cluster(s, Vector((0, 0, .22 + .26 * .8)), 8 if not dormant else 4, .13, CITRUS, (dark, light), width=.9,
            droop=.12, tip=tip, lean=Vector((0, 0, .6)))
    for p, d, level, _ in nodes[1::4]:
        cluster(s, p, 4 if not dormant else 2, .12, CITRUS, (dark, light), width=.9, droop=.2, tip=tip)
    outer = [e[0] for e in ends]
    if grown:
        for p in spaced(s, outer, 4 if look == "fruit" else 7, .6):
            out = outward(p)
            s.flower(p + out * .1 + UP * .02, (out + UP * .5).normalized(), .036, (rgb("f2ece0"), rgb("fffdf6")),
                     (rgb("e2c840"), rgb("f6e070")), cup=.35, detail=1)
            s.bud(p + out * .08 + UP * .07, (UP + out).normalized(), .013, (rgb("b07aa0"), rgb("f2e4ec")))
    if look == "fruit":
        for i, p in enumerate(spaced(s, outer, 6, .8)):
            out = outward(p)
            anchor = p + out * .11 + DOWN * .07
            s.stem([p, (p + anchor) / 2 + out * .01, anchor], .005, .004, bark, sides=4)
            ripe = i % 4 != 3
            skin = (rgb("d8a818"), rgb("fbe45a")) if ripe else (rgb("6a9a2a"), rgb("aac85a"))
            axis = (DOWN + out * .2).normalized()
            s.orb(anchor + axis * .055, axis, .05, citrus_paint(skin), length=.125, sides=8, rings=5,
                  finish="waxy", shape=lambda t: sin(pi * t) ** .75 * (1 - .25 * max(0, t - .85) / .15))
    occlude(plant, strength=.35)
    soften(plant)
    fit(plant, height)


AUTUMN = ((rgb("9a2a1c"), rgb("e86a2c")), (rgb("b8501c"), rgb("f2a23a")), (rgb("a8701c"), rgb("f2c84a")))


def autumn(s):
    return s.rng.choice(AUTUMN)


def cherry_tree(plant, stage, look, *, seed, height):
    s = Sculptor(plant, seed)
    dark, light = rgb("2c5a26"), rgb("7fae4a")
    bark = (rgb("4a3530"), rgb("8a6a5c"))
    if stage == "seedling":
        seedling(s, CHERRY, (dark, light), (rgb("6a4a3a"), rgb("8a6a50")), size=.13, finish="matte")
        soften(plant)
        fit(plant, .42)
        return
    if stage == "autumn":
        stage, look = "growing", "autumn"
    bare = stage == "dormant"
    blossom = stage == "blooming" and look != "fruit"
    grown = stage == "blooming" or bare
    nodes, ends = tree(s, trunk=.18, scaffolds=4 if grown else 3, forks=(2, 2), spread=.26, radius=.032, bark=bark,
                       twigs=2 if bare else 0, lift=.4)
    leafy = dict(spokes=6, width=.82, droop=.32, serrate=.12, finish="matte", lean=Vector((0, 0, .2)))
    if look == "autumn":
        for p, d, level in ends:
            cluster(s, p, (3, 5, 6)[level], .135, CHERRY, autumn, **leafy)
        for p, d, level, _ in nodes[1::5]:
            cluster(s, p, 4, .12, CHERRY, autumn, **leafy)
    elif bare:
        for p, d, level in ends:
            s.bud(p + d.normalized() * .015, d, .011, (rgb("6a3a30"), rgb("a06a50")))
    elif blossom:
        petals = (rgb("f4cdd8"), rgb("fff8f8"))
        for p, d, level in ends:
            cluster(s, p, 2 if level < 2 else 1, .07, CHERRY, (rgb("6a9a40"), rgb("b6d470")), **leafy)
            for i in range((3, 3, 4)[level]):
                facing = (Vector((s.jitter(1), s.jitter(1), s.jitter(1))) + UP * .6).normalized()
                s.flower(p + facing * .055, facing, .032, petals, (rgb("d89aa8"), rgb("f0d070")), cup=.4,
                         outline=ROUND_PETAL, width=1., detail=1)
        for p, d, level, _ in nodes:
            if level >= 1 and s.rng.random() < .1:
                facing = (outward(p) + UP).normalized()
                s.flower(p, facing, .032, petals, (rgb("d89aa8"), rgb("f0d070")), cup=.4, outline=ROUND_PETAL,
                         width=1., detail=1)
    else:
        for p, d, level in ends:
            cluster(s, p, (3, 3, 5)[level], .15, CHERRY, (dark, light), tip=rgb("a2c466"), rib=rgb("8aaf5a"), **leafy)
        for p, d, level, _ in nodes[1::6]:
            cluster(s, p, 3, .13, CHERRY, (dark, light), tip=rgb("a2c466"), **leafy)
    if look == "fruit":
        skin = (rgb("5a0a14"), rgb("d02a40"))
        for p in spaced(s, [e[0] for e in ends], 7, .6):
            anchor = p + outward(p) * .1 + DOWN * .02
            for side in (-1, 1):
                swing = Vector((-outward(p).y, outward(p).x, 0)) * side * .025
                end = anchor + swing + DOWN * .09
                s.stem([anchor, end], .0025, .002, (rgb("4f6a2a"), rgb("7f9a45")), sides=3)
                s.orb(end + DOWN * .02, DOWN, .025, lambda t, a, q: mix(skin[0], skin[1],
                      clamp(.45 + .35 * sin(a + 1.1) + .1 * t)), length=.045, sides=6, rings=4, finish="gloss")
    occlude(plant, strength=.35)
    soften(plant)
    fit(plant, height)


MARBLE = rgb("f1ecd2")


def marbled(s, dark, light, amount, rib):
    seed = s.rng.uniform(0, tau)
    shift = s.jitter(.06)

    def paint(u, a, p):
        c = mix(dark, light, clamp(.15 + .65 * u + .1 * wash(p, 6)))
        streak = sin(9 * a + 6 * u + seed) + .7 * sin(17 * a - 11 * u + 2 * seed) + .5 * sin(29 * u + seed)
        c = mix(c, MARBLE, clamp((streak - 1 + 2 * amount) * 1.7) * .95)
        if abs(a) < .09:
            c = mix(c, rib, .6)
        return lift(c, shift)
    return paint


RIM = .44


# Built to the large pot's measure, since its vines hang over the rim: the origin is the soil's centre and the rim
# stands just above it.
def pothos(plant, stage, look, *, seed):
    s = Sculptor(plant, seed)
    dark, light, rib = rgb("1f5a28"), rgb("5e9a40"), rgb("dfe6b8")
    vine = (rgb("5a8a40"), rgb("9ab866"))
    dormant = stage == "dormant"
    if dormant:
        dark, light = mix(dark, FADED, .35), mix(light, FADED, .45)
    amount = .4
    trails, mound, length = {"seedling": (0, 3, 0), "growing": (4, 14, .34), "blooming": (6, 18, .55),
                             "dormant": (4, 9, .36)}[stage]

    def leaf_at(p, yaw, size, pitch=.1):
        stalk = heading(yaw, pitch + .6) * size * .3
        s.stem([p, p + stalk * .5 + Vector((0, 0, size * .05)), p + stalk], .0035, .003, vine, sides=3)
        yellow = dormant and s.rng.random() < .3
        colors = (rgb("b8a040"), rgb("e8d878")) if yellow else (dark, light)
        s.leaf(p + stalk, heading(yaw, pitch), size, HEART, marbled(s, *colors, amount, rib), width=.92, spokes=10,
               rings=2, fold=.12, droop=.16, arch=.08, twist=s.jitter(.3), roll=s.jitter(.3), finish="waxy")

    turn = s.rng.uniform(0, tau)
    small = .55 if stage == "seedling" else 1
    for i in range(mound):
        turn += 2.4
        reach = (.06 + .2 * s.rng.random()) * small
        rise = (.08 + .14 * s.rng.random()) * small
        top = Vector((cos(turn) * reach, sin(turn) * reach, rise))
        s.stem(bend(Vector((cos(turn) * .02, sin(turn) * .02, 0)), top, top.length, 3, pull=Vector((0, 0, .3))),
               .006, .004, vine, sides=4)
        leaf_at(top, turn + s.jitter(.6), (.24 + .08 * s.rng.random()) * (small ** .5), radians(12) + s.jitter(.25))
        if stage != "seedling" and s.rng.random() < .7:
            leaf_at(top * .55, turn + 2 + s.jitter(.6), .2, radians(-2))
    for i in range(trails):
        yaw = tau * i / trails + s.jitter(.4)
        out = Vector((cos(yaw), sin(yaw), 0))
        side = Vector((-out.y, out.x, 0))
        drop = length * (.6 + .5 * s.rng.random())
        points = [out * .05 + Vector((0, 0, .02)), out * .25 + Vector((0, 0, .07)), out * (RIM - .01) + Vector((0, 0, .075)),
                  out * (RIM + .045) + Vector((0, 0, .02))]
        steps = max(2, int(drop / .085))
        for k in range(1, steps + 1):
            t = k / steps
            points.append(out * (RIM + .06 + .05 * t) + side * .04 * sin(3 * t + i) + Vector((0, 0, .02 - drop * t)))
        s.stem(points, .005, .003, vine, sides=4)
        for k in range(2, len(points)):
            p = points[k]
            size = .2 * (1 - .4 * k / len(points)) * (1 + s.jitter(.12))
            facing = atan2(out.y, out.x) + (.9 if k % 2 else -.9)
            leaf_at(p, facing, size, radians(-30 if p.z < 0 else 10) + s.jitter(.2))
    occlude(plant, strength=.25, floor=.85)
    soften(plant)
