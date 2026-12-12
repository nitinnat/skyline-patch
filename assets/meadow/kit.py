import importlib.util
import sys
from math import cos, pi, sin, tau
from pathlib import Path

from mathutils import Vector

ASSETS = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("buildings_kit", ASSETS / "buildings/kit.py")
buildings = importlib.util.module_from_spec(spec)
spec.loader.exec_module(buildings)

UP = buildings.UP
lit, mix, rgb = buildings.lit, buildings.mix, buildings.rgb
GOLDEN = pi * (3 - 5 ** .5)


def heading(angle, lift=0):
    return Vector((cos(angle), lift, sin(angle)))


def across(out):
    return Vector((-out.z, 0, out.x)).normalized()


# An outline for `fan`: `count` points round a circle, each its own `shade`.
def ring(count, shade=1):
    return tuple((cos(tau * i / count), sin(tau * i / count), shade) for i in range(count))


# The plane a flower head faces in: its facing, and two directions across it.
def plane(facing):
    facing = facing.normalized()
    side = facing.cross(Vector((1, 0, 0))).normalized()
    return facing, side, facing.cross(side)


# A meadow detail in the game's frame: x to the right, y up, z towards the camera, its root at the origin and the
# ground at y = 0. It is drawn thousands of times, so every shape is cut from as few triangles as will hold its
# outline. The game shades the soft kinds as one dome and tints the grassy ones by the ground they stand in, so their
# colours here are pale values the tint lands on.
class Detail(buildings.Building):
    def mesh(self, vertices, faces, colors, smooth=True):
        self.surface(vertices, faces, colors, smooth=smooth, weather=False)

    # A blade from `root` arching out along `out`: a tapered strip of two pairs and a point, darker at its foot.
    def blade(self, root, out, length, width, lean, color, tip=None, twist=0):
        root = Vector(root)
        side = across(out) * cos(twist) + UP * sin(twist) * .3
        bend = lambda t: root + out * (lean * length * t ** 1.7) + UP * (length * (t - .25 * lean * t ** 2))
        mid = bend(.5)
        self.mesh(
            [root - side * width / 2, root + side * width / 2, mid - side * width * .36, mid + side * width * .36, bend(1)],
            [(0, 1, 3, 2), (2, 3, 4)],
            [lit(color, .74), lit(color, .74), lit(color, .94), lit(color, .94), tip or color],
        )

    # A flat outline in the plane of `along` and `side` from `base`, `size` long, fanned from an inner point lifted by
    # `cup`: (along, across, shade) for each point of `outline`, and the inner point's own shade.
    def fan(self, base, along, side, size, outline, inner, color, cup=0, up=UP):
        base = Vector(base)
        place = lambda a, s, h=0: base + along * (a * size) + side * (s * size) + up * (h * size)
        ring = [place(a, s, cup * (a ** 2 + s ** 2)) for a, s, _ in outline]
        vertices = [place(inner[0], inner[1]), *ring]
        colors = [lit(color, inner[2]), *(lit(color, k) for _, _, k in outline)]
        n = len(outline)
        self.mesh(vertices, [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)], colors)

    # A narrow petal or leaf of two triangles, widest a little past its middle.
    def petal(self, base, along, side, length, width, color, tip):
        base = Vector(base)
        middle = base + along * (length * .55)
        self.mesh([base, middle - side * width / 2, base + along * length, middle + side * width / 2], [(0, 1, 2), (0, 2, 3)],
                  [lit(color, .82), color, tip, color])

    # A thin upright strip from point to point along `path`, `width` across at the foot and narrowing to its top.
    def stalk(self, path, width, color, out=Vector((1, 0, 0))):
        side = across(out)
        vertices, colors, faces = [], [], []
        for k, p in enumerate(path):
            t = k / (len(path) - 1)
            w = width * (1 - .5 * t) / 2
            vertices += [Vector(p) - side * w, Vector(p) + side * w]
            colors += [lit(color, .7 + .3 * t)] * 2
            if k:
                faces.append((2 * k - 2, 2 * k - 1, 2 * k + 1, 2 * k))
        self.mesh(vertices, faces, colors)

    # A stone half sunk in the soil: rings of (radius, height) around a crown, each point pushed in or out a little so
    # no two stones share a shape, worn darker and damp where it meets the soil and flecked with lichen on top.
    def stone(self, at, size, height, color, sides=7, lichen=0):
        at = Vector(at)
        pick = self.random
        bumps = [pick.uniform(.82, 1.12) for _ in range(sides)]
        vertices, colors, faces = [], [], []
        for k, (r, h, shade) in enumerate(((1, -.18, .6), (.94, .42, .9), (.62, .86, 1.06))):
            for i in range(sides):
                a = tau * i / sides
                vertices.append(at + Vector((cos(a) * size * r * bumps[i] * 1.25, h * height * pick.uniform(.9, 1.1), sin(a) * size * r * bumps[i])))
                tone = lit(color, shade * pick.uniform(.94, 1.06))
                colors.append(mix(tone, (.66, .68, .44), lichen * pick.random() * k / 2))
                if k:
                    low, high, j = (k - 1) * sides, k * sides, (i + 1) % sides
                    faces.append((low + i, high + i, high + j, low + j))
        vertices.append(at + Vector((pick.uniform(-.15, .15) * size, height, pick.uniform(-.15, .15) * size)))
        colors.append(lit(color, 1.12))
        top = len(vertices) - 1
        faces += [(2 * sides + (i + 1) % sides, 2 * sides + i, top) for i in range(sides)]
        self.mesh(vertices, faces, colors)

    # A small pointed leaf from `at` on a surface whose outward normal there is `out`, each point laid `onto` the
    # surface so the leaf follows its curve and takes the light, and the snow, as the surface does.
    def leaflet(self, at, out, length, color, onto):
        out = out.normalized()
        spin = self.random.uniform(0, tau)
        tangent = (across(out) if abs(out.y) < .95 else Vector((1, 0, 0))).normalized()
        along = tangent * cos(spin) + out.cross(tangent) * sin(spin)
        side = out.cross(along).normalized()
        at = Vector(at)
        self.mesh(
            [onto(p) for p in (at, at + along * length * .45 - side * length * .24, at + along * length * .45 + side * length * .24, at + along * length)],
            [(0, 1, 3), (0, 3, 2)],
            [lit(color, .8), color, color, lit(color, 1.12)],
        )
