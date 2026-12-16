import importlib.util
import random
import sys
from itertools import product
from math import cos, floor, pi, sin, sqrt, tau
from pathlib import Path

from mathutils import Vector

ASSETS = Path(__file__).resolve().parents[1]

spec = importlib.util.spec_from_file_location("decor_kit", ASSETS / "decor/kit.py")
decor = importlib.util.module_from_spec(spec)
sys.modules["decor_kit"] = decor
spec.loader.exec_module(decor)

UP = Vector((0, 1, 0))
lit, mix = decor.lit, decor.mix

# Landscaping is light and shade, not colour: the game tints each piece with the season's hedge, shrub, pine, bloom
# or bark colour, multiplying it by what is painted here: white is the season's colour at full light, warming towards
# the sun and cooling into the shade. Stone keeps a little weather of its own.
SUN = (1, 1, .9)
SHADE = (.78, .86, .86)


def tone(k, warm=0):
    return lit(mix(SHADE, SUN, warm), k)


# A slow, smooth swell over space, about -1 to 1, the same wherever it is asked for.
def swell(p, scale, seed):
    x, y, z = p.x * scale, p.y * scale, p.z * scale
    return (sin(x * 1.7 + y * .9 + seed) * cos(z * 1.3 - x * .6 + seed * 1.9) + .6 * sin(y * 2.3 - z * 1.1 + seed * 2.7)) / 1.6


# Leaf clumps packed over space, each a dome about a point scattered in its own cell `size` across: how high the
# tallest dome stands at `p`, 0 to 1, and its clump's own tone, -1 to 1. Where two domes meet is a crease.
def clumps(p, size, seed):
    home = [floor(c / size) for c in p]
    best, shade = 0, 0
    for step in product((-1, 0, 1), repeat=3):
        cell = [h + s for h, s in zip(home, step)]
        pick = random.Random(cell[0] * 73856093 ^ cell[1] * 19349663 ^ cell[2] * 83492791 ^ seed)
        centre = Vector([(c + pick.random()) * size for c in cell])
        height = 1 - ((p - centre).length / size) ** 2
        if height > best:
            best, shade = height, pick.uniform(-1, 1)
    return best, shade


def stops(half, inner, interior, arc):
    middle = [-inner + 2 * inner * k / interior for k in range(interior + 1)] if inner > 1e-6 else [0]
    ends = [inner + (half - inner) * k / arc for k in range(1, arc + 1)]
    return [-e for e in reversed(ends)] + middle + ends


class Plot(decor.Piece):
    # A clipped shape: a box `half` across each way with its edges rounded by `radius`, its centre at `at`, its skin
    # packed with leaf clumps `clump` across that stand out of it by `bumps`, and swelling a little here and there where
    # the shears missed. Its flat middles are cut about every `step` and each rounded edge `arc` times; the foot is left
    # open. Painted lighter towards the top, on each clump's crown and on what faces the sky, darker in the creases.
    def clipped(self, half, at, radius, step, clump, bumps, seed, arc=2, depth=1, part="Body"):
        half, at = Vector(half), Vector(at)
        inner = Vector([max(h - radius, 0) for h in half])
        axes = [stops(half[i], inner[i], max(1, round(2 * inner[i] / step)), arc) for i in range(3)]
        index, vertices, colors, faces = {}, [], [], []

        def skin(q):
            core = Vector([max(-inner[i], min(inner[i], q[i])) for i in range(3)])
            out = (q - core).normalized()
            p = core + out * radius
            dome, shade = clumps(p, clump, seed)
            bulge = swell(p, 2.6, seed + 9)
            return at + p + out * (bumps * (sqrt(dome) - .5) + bumps * .5 * bulge), out, dome, shade

        def vertex(q):
            key = tuple(round(c * 1e5) for c in q)
            if key not in index:
                p, out, dome, shade = skin(q)
                rise = (p.y - at.y + half.y) / (2 * half.y)
                light = depth * (.58 + .2 * rise ** .8 + .12 * out.y + .32 * sqrt(dome) + .07 * shade)
                index[key] = len(vertices)
                vertices.append(p)
                colors.append(tone(light, .2 + .6 * dome))
            return index[key]

        for axis in range(3):
            u, v = [k for k in range(3) if k != axis]
            for side in (-1, 1):
                if axis == 1 and side < 0:
                    continue
                for i in range(len(axes[u]) - 1):
                    for j in range(len(axes[v]) - 1):
                        corners = []
                        for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1)):
                            q = Vector((0, 0, 0))
                            q[axis] = side * half[axis]
                            q[u], q[v] = axes[u][i + du], axes[v][j + dv]
                            corners.append(vertex(q))
                        outward = (u + 1) % 3 == v
                        faces.append(tuple(corners) if outward == (side > 0) else tuple(reversed(corners)))
        self.surface(vertices, faces, colors, part, smooth=True, weather=False)
        return lambda q: skin(Vector(q))[:2]

    # A leaf folded along its midrib, from `base` out along `forward`, `width` across its widest `widest` of the way
    # along it, arching up by `arch` and its tip bent down by `droop`. Its top is painted `light`; with `both`, its
    # underside is drawn too, darker. A flat leaf is two triangles, an arching one four.
    def blade(self, base, forward, length, width, light=1, droop=0, fold=.35, arch=0, widest=.45, both=True, part="Body", warm=.6):
        base, forward = Vector(base), Vector(forward).normalized()
        side = forward.cross(UP)
        side = side.normalized() if side.length > 1e-4 else Vector((1, 0, 0))
        up = side.cross(forward).normalized()
        middle = base + forward * length * widest + up * arch * length
        tip = base + forward * length - up * droop * length
        edge = middle - up * width * fold
        if arch:
            points = [base, edge + side * width, middle, edge - side * width, tip]
            faces = [(0, 1, 2), (0, 2, 3), (1, 4, 2), (2, 4, 3)]
            paint = [.8, .95, 1.04, .95, 1.02]
        else:
            points = [base, edge + side * width, tip, edge - side * width]
            faces = [(0, 1, 2), (0, 2, 3)]
            paint = [.8, .95, 1.05, .95]
        self.surface(points, faces, [tone(light * k, warm * min(1, k)) for k in paint], part, smooth=True, weather=False)
        if both:
            self.surface([p - up * .002 for p in points], [f[::-1] for f in faces], [tone(light * .6)] * len(points), part, smooth=True,
                         weather=False)

    # Leaves lying close over a clipped skin, `count` of them spread evenly over its sides and top above `low`, each a
    # single blade tilted out of it by `tilt` and pointing roughly up its sides: the leafy coat of a clipped shrub,
    # mottled leaf by leaf, the skin showing dark between them.
    def coat(self, skin, half, count, length, width, low=0, part="Body", tilt=.2):
        pick = self.random
        half = Vector(half)
        sides = [(axis, side) for axis in range(3) for side in (-1, 1) if not (axis == 1 and side < 0)]
        areas = []
        for axis, _ in sides:
            u, v = [k for k in range(3) if k != axis]
            areas.append(4 * half[u] * (half[v] - (low if v == 1 else 0) / 2))
        for k in range(count):
            share = (k + pick.random()) / count * sum(areas)
            n = 0
            while share > areas[n]:
                share -= areas[n]
                n += 1
            axis, side = sides[n]
            q = Vector((pick.uniform(-1, 1) * half.x, pick.uniform(-half.y + low, half.y), pick.uniform(-1, 1) * half.z))
            q[axis] = side * half[axis]
            base, out = skin(q)
            if out.cross(UP).length < .3:
                turn = pick.uniform(0, tau)
                along = Vector((cos(turn), 0, sin(turn)))
            else:
                along = (UP - out * out.dot(UP)).normalized()
            self.leaf(base, out, along, length, width, part, tilt)

    # A single leaf lying close over a surface at `base` facing `out`, pointing roughly `along` it and tilted out of it
    # by `tilt`, lighter at its tip.
    def leaf(self, base, out, along, length, width, part="Body", tilt=.2):
        pick = self.random
        across = out.cross(along)
        spin = pick.uniform(-.7, .7)
        along, across = along * cos(spin) + across * sin(spin), across * cos(spin) - along * sin(spin)
        size, reach, light = width * pick.uniform(.8, 1.2), length * pick.uniform(.8, 1.2), pick.uniform(.84, 1.14)
        foot = base - out * .012 - along * size * .3
        self.surface([foot - across * size, base + along * reach + out * reach * tilt, foot + across * size], [(0, 1, 2)],
                     [tone(light * .8, .3), tone(light * 1.08, .9), tone(light * .86, .4)], part, weather=False)

    # A small rounded mass of leaves or florets, lighter on top, with its lumps in its own light.
    def tuft(self, centre, radii, light=1, sides=7, rings=4, lumps=.12, warm=.5, part="Body"):
        centre = Vector(centre)
        pick = self.random
        vertices, colors, faces = [centre - Vector((0, radii[1], 0))], [tone(light * .55)], []
        for k in range(1, rings + 1):
            angle = pi * k / (rings + 1)
            for i in range(sides):
                around = tau * (i + .5 * (k % 2)) / sides
                reach = 1 + pick.uniform(-lumps, lumps)
                out = Vector((radii[0] * sin(angle) * cos(around), -radii[1] * cos(angle), radii[2] * sin(angle) * sin(around)))
                vertices.append(centre + out * reach)
                rise = k / rings
                colors.append(tone(light * (.6 + .42 * rise + .5 * (reach - 1) + pick.uniform(-.05, .05)), warm * rise))
        vertices.append(centre + Vector((0, radii[1], 0)))
        colors.append(tone(light * 1.04, warm))
        last = len(vertices) - 1
        for i in range(sides):
            after = (i + 1) % sides
            faces.extend(((0, 1 + i, 1 + after), (last, last - sides + after, last - sides + i)))
            for start in range(1, last - sides, sides):
                faces.append((start + i, start + sides + i, start + sides + after, start + after))
        self.surface(vertices, faces, colors, part, smooth=True, weather=False)

    # Leafy lobes heaped into one mass, each a lumpy ball `radii` across about its centre with a few points pulled out
    # into tufts, painted as one: lighter towards its top and on what faces the sky, darker low down and in the creases
    # where lobes meet, each lobe a little off its neighbours. With `leaves`, each lobe is coated with that many leaves
    # over its upper side wherever no other lobe covers it.
    def mass(self, lobes, sides=7, rings=4, lumps=.1, tufts=.25, leaves=0, length=.12, width=.07, part="Body"):
        pick = self.random
        lobes = [(Vector(c), Vector(r)) for c, r in lobes]
        points = []
        for n, (centre, radii) in enumerate(lobes):
            shade = pick.uniform(-.06, .06)
            offset = len(points)
            ring = [(0, -1)] + [(k, i) for k in range(1, rings + 1) for i in range(sides)] + [(rings + 1, 0)]
            for k, i in ring:
                angle = pi * k / (rings + 1)
                around = tau * (i + .5 * (k % 2)) / sides
                out = Vector((sin(angle) * cos(around), -cos(angle), sin(angle) * sin(around)))
                tuft = pick.random() < tufts
                reach = 1 + pick.uniform(-lumps, lumps) + (.12 if tuft else 0)
                p = centre + Vector((out.x * radii.x, out.y * radii.y, out.z * radii.z)) * reach
                points.append((p, out, n, shade + (.08 if tuft else 0)))
            last = offset + len(ring) - 1
            faces = []
            for i in range(sides):
                after = (i + 1) % sides
                faces.extend(((offset, offset + 1 + i, offset + 1 + after), (last, last - sides + after, last - sides + i)))
                for start in range(offset + 1, last - sides, sides):
                    faces.append((start + i, start + sides + i, start + sides + after, start + after))
            lobes[n] = (centre, radii, faces)
        low = min(p.y for p, *_ in points)
        high = max(p.y for p, *_ in points)
        colors = []
        for p, out, n, shade in points:
            crease = 0
            for m, (centre, radii, _) in enumerate(lobes):
                if m != n:
                    away = p - centre
                    near = Vector((away.x / radii.x, away.y / radii.y, away.z / radii.z)).length
                    crease = max(crease, min(1, max(0, (1.35 - near) / .5)))
            rise = (p.y - low) / max(high - low, .01)
            light = .6 + .36 * rise ** .9 + .16 * out.y - .26 * crease + shade + pick.uniform(-.03, .03)
            colors.append(tone(light, min(1, max(0, (light - .6) / .5))))
        self.surface([p for p, *_ in points], [face for *_, faces in lobes for face in faces], colors, part, smooth=True, weather=False)
        for n, (centre, radii, _) in enumerate(lobes):
            for k in range(leaves):
                rise = 1 - 1.5 * (k + .5) / leaves
                ring = sqrt(max(0, 1 - rise * rise))
                out = Vector((cos(k * 2.39996) * ring, rise, sin(k * 2.39996) * ring))
                base = centre + Vector((out.x * radii.x, out.y * radii.y, out.z * radii.z))
                if any(Vector([(base - c)[i] / r[i] for i in range(3)]).length < .97 for m, (c, r, _) in enumerate(lobes) if m != n):
                    continue
                along = (UP - out * out.dot(UP)).normalized() if abs(out.y) < .9 else Vector((cos(k), 0, sin(k)))
                self.leaf(base, out, along, length, width, part)

    # A limb through `path`, `radii` thick and closed to a point where the last is 0, shaded round its girth and lighter
    # as it rises, `light` at its brightest.
    def limb(self, path, radii, sides=5, light=1, part="Body"):
        points = [Vector(p) for p in path]
        pick = self.random
        flat = UP if abs((points[-1] - points[0]).normalized().y) < .9 else Vector((1, 0, 0))
        low, high = points[0].y, max(points[-1].y, points[0].y + .01)
        twist = pick.uniform(0, tau)
        vertices, colors, faces = [], [], []
        for k, (point, radius) in enumerate(zip(points, radii)):
            tangent = (points[min(k + 1, len(points) - 1)] - points[max(0, k - 1)]).normalized()
            across = tangent.cross(flat).normalized()
            normal = tangent.cross(across)
            if radius == 0:
                vertices.append(point)
                colors.append(tone(.95 * light, .3))
                continue
            for i in range(sides):
                angle = twist + tau * i / sides
                vertices.append(point + radius * (cos(angle) * across + sin(angle) * normal))
                rise = (point.y - low) / (high - low)
                colors.append(tone(light * (.66 + .22 * rise + .16 * cos(angle + 1.1) + pick.uniform(-.04, .04)), .3))
        rings = [list(range(k * sides, (k + 1) * sides)) for k in range(len(points) - (radii[-1] == 0))]
        for lower, upper in zip(rings, rings[1:]):
            for i in range(sides):
                faces.append((lower[i], lower[(i + 1) % sides], upper[(i + 1) % sides], upper[i]))
        if radii[-1] == 0:
            top = len(vertices) - 1
            faces.extend((rings[-1][i], rings[-1][(i + 1) % sides], top) for i in range(sides))
        self.surface(vertices, faces, colors, part, smooth=True, weather=False)
