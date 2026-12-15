import os
import random
from math import acos, ceil, cos, pi, sin, sqrt, tau
from pathlib import Path

import bpy
import numpy
from mathutils import Matrix, Vector

UP = Vector((0, 0, 1))


def rgb(hex_color):
    return tuple(int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4))


def linear(color):
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in color)


def mix(a, b, t):
    t = min(1, max(0, t))
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def direction(azimuth, lift):
    return Vector((cos(azimuth) * cos(lift), sin(azimuth) * cos(lift), sin(lift)))


# A path that leaves `start` along `heading` and bends towards `pull` as it goes, in `steps` straight runs.
def bough(start, heading, length, steps, pull=UP, bend=.35):
    points = [Vector(start)]
    heading = Vector(heading).normalized()
    for _ in range(steps):
        points.append(points[-1] + heading * (length / steps))
        heading = (heading + Vector(pull) * bend).normalized()
    return points


def along(path, share):
    at = share * (len(path) - 1)
    k = min(int(at), len(path) - 2)
    return path[k].lerp(path[k + 1], at - k)


def heading_at(path, share):
    k = min(int(share * (len(path) - 1)), len(path) - 2)
    return (path[k + 1] - path[k]).normalized()


def _icosphere(detail):
    t = (1 + sqrt(5)) / 2
    points = [Vector(p).normalized() for p in (
        (-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t),
        (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1))]
    faces = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2),
             (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11),
             (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    for _ in range(detail):
        middles = {}

        def middle(a, b):
            key = (min(a, b), max(a, b))
            if key not in middles:
                points.append((points[a] + points[b]).normalized())
                middles[key] = len(points) - 1
            return middles[key]

        split = []
        for a, b, c in faces:
            ab, bc, ca = middle(a, b), middle(b, c), middle(c, a)
            split += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        faces = split
    return points, faces


def _octasphere():
    points = [Vector(p) for p in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))]
    faces = [(0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)]
    split = []
    for a, b, c in faces:
        middles = []
        for u, v in ((a, b), (b, c), (c, a)):
            middle = (points[u] + points[v]).normalized()
            found = next((i for i, p in enumerate(points) if (p - middle).length < 1e-6), None)
            if found is None:
                points.append(middle)
                found = len(points) - 1
            middles.append(found)
        ab, bc, ca = middles
        split += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
    return points, split


# Balls to shape leaf clusters from, by how many triangles they spend: 20, 32 and 80.
BALLS = {0: _icosphere(0), 1: _octasphere(), 2: _icosphere(1)}
BARK = [linear(rgb(c)) for c in ("483a31", "6a5747", "8b7662")]
# The fixed-tilt farm camera looks at trees from above, and the trees stand turned every way.
SIGHTS = numpy.array([tuple(direction(tau * k / 48, pi / 180 * lift)) for lift in range(0, 91, 5) for k in range(48)])
# A direction is at most 2.5 degrees up and 3.75 degrees round from its nearest sample.
SIGHT_STEP = 2 * sqrt(sin(pi / 144) ** 2 + sin(pi / 96) ** 2)
# The tree shader bends all vertices above this height by the same shear (woods.ts). Its inverse maps
# upward rays to upward rays, so use only faces and lobes entirely above the bend.
BEND_START = .8
# Every point of a triangle lies within CLEAR of one of its grid samples.
CLEAR = .02


# One tree: wood painted in its own colours and foliage painted as light and shade for the game to tint. A vertex's
# colour alpha says which it is: 0 keeps the colour as painted, 1 is multiplied by twice the tree's leaf colour. A `far`
# tree is built exactly as its near twin from the same seed, and leaves out faces the camera can never see.
class Tree:
    def __init__(self, seed, far=False):
        self.random = random.Random(seed)
        self.far = far
        self.points = []
        self.faces = []
        self.flat = []
        self.paint = []
        self.leaves = []
        self.lobes = []
        self.solids = []

    def _add(self, points, faces, paint, flat):
        offset = len(self.points)
        self.points += points
        self.faces += [tuple(i + offset for i in face) for face in faces]
        self.flat += [flat] * len(faces)
        self.paint += paint
        return offset

    # A limb of `sides` round `path`, open at its start and closed to a point where its last radius is 0.
    def limb(self, path, radii, sides=5, bark=BARK, flare=0):
        points, faces, paint = [], [], []
        low, high = path[0].z, max(path[-1].z, path[0].z + .01)
        tangent = (path[1] - path[0]).normalized()
        across = tangent.cross(Vector((0, 1, 0)) if abs(tangent.y) < .9 else Vector((1, 0, 0))).normalized()
        twist = self.random.random() * tau
        rings = []
        for k, (point, radius) in enumerate(zip(path, radii)):
            if k:
                tangent = (path[min(k + 1, len(path) - 1)] - path[k - 1]).normalized()
                across = (across - tangent * across.dot(tangent)).normalized()
            side = tangent.cross(across)
            if radius == 0:
                rings.append([len(points)])
                points.append(point)
                paint.append((*mix(bark[1], bark[2], .7), 0))
                continue
            ring = []
            for i in range(sides):
                angle = twist + tau * i / sides
                width = radius * (1 + (flare * (.75 + .5 * self.random.random()) if k == 0 else 0))
                ring.append(len(points))
                points.append(point + width * (cos(angle) * across + sin(angle) * side))
                rise = (point.z - low) / (high - low)
                tone = .25 + .5 * rise + .28 * cos(angle + 1.1) + .12 * (self.random.random() - .5)
                paint.append((*(mix(bark[0], bark[1], tone * 2) if tone < .5 else mix(bark[1], bark[2], tone * 2 - 1)), 0))
            rings.append(ring)
        for lower, upper in zip(rings, rings[1:]):
            for i in range(sides):
                a, b = lower[i], lower[(i + 1) % sides]
                if len(upper) == 1:
                    faces.append((a, b, upper[0]))
                else:
                    faces.append((a, b, upper[(i + 1) % sides], upper[i]))
        self._add(points, faces, paint, False)

    # A lobe of leaves: a lumpy ball of `detail` squashed to `radii`, a few of its points pulled out into tufts that
    # catch the light. Its paint and its normals are settled in `shade`, once every lobe is known.
    def puff(self, centre, radii, detail=1, tone=0, hue=(1, 1, 1), lump=.07, tufts=.3):
        ball, faces = BALLS[detail]
        spin = Matrix.Rotation(self.random.random() * tau, 3, "Z") @ Matrix.Rotation(self.random.random() * .5, 3, "X")
        size = Vector(radii) if hasattr(radii, "__len__") else Vector((radii, radii, radii * .82))
        centre = Vector(centre)
        points, tones = [], []
        for p in ball:
            out = spin @ p
            tuft = self.random.random() < tufts
            reach = 1 + lump * (self.random.random() * 2 - 1) + (.1 if tuft else 0)
            points.append(centre + Vector((out.x * size.x, out.y * size.y, out.z * size.z)) * reach)
            tones.append(tone + (.07 if tuft else -.02))
        offset = self._add(points, faces, [None] * len(points), False)
        self.solids.append(range(len(self.faces) - len(faces), len(self.faces)))
        lobe = len(self.lobes)
        self.lobes.append((centre, size))
        self.leaves += [(offset + i, lobe, tones[i], hue) for i in range(len(points))]

    # A billow of leaves round `centre`: a core and `lobes` smaller lobes standing out of its upper side, each its
    # own size and tone.
    def cloud(self, centre, radius, lobes, detail=1, tone=0, hue=(1, 1, 1), spread=.07, core=True):
        centre = Vector(centre)
        if core:
            self.puff(centre, radius * .74, detail, tone - .05, hue)
        turn = self.random.random() * tau
        for k in range(lobes):
            lift = 1 - 1.25 * (k + .5) / lobes
            ring = sqrt(max(0, 1 - lift * lift))
            turn += 2.4
            out = Vector((cos(turn) * ring, sin(turn) * ring, lift * .78))
            size = radius * self.random.uniform(.44, .6)
            self.puff(centre + out * radius * .6, size, detail, tone + self.random.uniform(-spread, spread), hue)

    # A sheet of foliage from points joined in triangles, shaded by the `normals` and painted by the `tones` given
    # for each point.
    def sheet(self, points, faces, normals, tones, hue=(1, 1, 1)):
        offset = self._add(points, faces, [None] * len(points), False)
        self.leaves += [(offset + i, normals[i], tones[i], hue) for i in range(len(points))]

    # A small part in one colour of its own that the season does not tint, such as a blossom or an apple.
    def bead(self, centre, radius, color, detail=0, flat=True):
        ball, faces = BALLS[detail]
        spin = Matrix.Rotation(self.random.random() * tau, 3, "Z") @ Matrix.Rotation(self.random.random() * 3, 3, "X")
        points, paint = [], []
        for p in ball:
            out = spin @ p
            points.append(Vector(centre) + out * radius * (1 + .12 * (self.random.random() * 2 - 1)))
            paint.append((*mix(color, (1, 1, 1), .18 * out.z + .05), 0))
        self._add(points, faces, paint, flat)

    # Paints the foliage: lighter and warmer towards the top of the crown and on what faces the sky, darker and
    # cooler underneath and in the creases where lobes meet, each lobe a little off its neighbours. Stored at half
    # strength, as the game doubles it. Normals lean out of the whole crown, so it shades as one soft mass.
    def shade(self):
        normals = [(0, 0, 0)] * len(self.points)
        if not self.leaves:
            return normals
        heights = [self.points[i].z for i, *_ in self.leaves]
        low, high = min(heights), max(heights)
        middle = sum((centre for centre, _ in self.lobes), Vector()) / max(len(self.lobes), 1)
        for index, lobe, tone, hue in self.leaves:
            point = self.points[index]
            sheet = isinstance(lobe, Vector)
            normal = lobe if sheet else ((point - self.lobes[lobe][0]).normalized() * .5 + (point - middle).normalized() * .5).normalized()
            normals[index] = tuple(normal)
            crease = 0
            for other, (at, size) in enumerate(self.lobes):
                if sheet or other != lobe:
                    away = point - at
                    near = Vector((away.x / size.x, away.y / size.y, away.z / size.z)).length
                    crease = max(crease, min(1, max(0, (1.45 - near) / .6)))
            rise = (point.z - low) / max(high - low, .01)
            light = .52 + .62 * rise ** .9 + .2 * normal.z - .24 * crease + tone + .05 * (self.random.random() - .5)
            warm = min(1, max(0, (light - .55) / .75))
            wash = mix((.8, .98, 1.2), (1.16, 1.03, .7), warm)
            self.paint[index] = (*(min(1, max(0, light * w * h / 2)) for w, h in zip(wash, hue)), 1)
        return normals

    def samples(self, face):
        corners = [self.points[i] for i in face]
        middles = [(a + b) / 2 for a, b in zip(corners, corners[1:] + corners[:1])]
        return corners + middles + [sum(corners, Vector()) / len(corners)]

    # Subdivide each triangle until its longest side is at most CLEAR * sqrt(3).
    def grid(self, triangles):
        for triangle in triangles:
            a, b, c = (self.points[i] for i in triangle)
            parts = max(1, ceil(max((b - a).length, (c - b).length, (a - c).length) / (CLEAR * sqrt(3))))
            yield from (a + (b - a) * i / parts + (c - a) * j / parts for i in range(parts + 1) for j in range(parts + 1 - i))

    def hidden(self, data):
        cores = []
        for (centre, size), solid in zip(self.lobes, self.solids):
            faces = [[self.points[i] for i in self.faces[k]] for k in solid]
            if any(p.z <= BEND_START for face in faces for p in face):
                continue
            origin, radii = numpy.array(tuple(centre)), numpy.array(tuple(size))
            # The smallest face-plane distance in scaled coordinates bounds an ellipsoid inside the closed lobe.
            a, b, c = ((numpy.array(faces) - origin) / radii).transpose(1, 0, 2)
            normals = numpy.cross(b - a, c - a)
            reach = ((normals * a).sum(1) / numpy.linalg.norm(normals, axis=1)).min()
            core = radii * (reach - 1e-5)
            if core.min() > CLEAR:
                way = SIGHTS / core
                cores.append((origin, core, way, (way * way).sum(1)))

        def blind(points):
            points = numpy.array([tuple(p) for p in points])
            blocked = numpy.zeros((len(points), len(SIGHTS)), dtype=bool)
            for origin, core, way, a in cores:
                start = (points - origin) / core
                b = start @ way.T
                travel = numpy.maximum(-b / a, 0)
                gap = (start * start).sum(1)[:, None] + travel * (2 * b + travel * a)
                # At this distance along the sampled ray, a neighboring ray can move by at most
                # CLEAR + travel * SIGHT_STEP. Reserve that much room inside the same lobe.
                limit = 1 - (CLEAR + travel * SIGHT_STEP) / core.min()
                blocked |= (limit > 0) & (gap < limit ** 2)
                if blocked.all():
                    return True
            return False

        data.calc_loop_triangles()
        triangles = [[] for _ in self.faces]
        for triangle in data.loop_triangles:
            triangles[triangle.polygon_index].append(tuple(triangle.vertices))
        return {k for k, face in enumerate(self.faces) if all(self.points[i].z > BEND_START for i in face)
                and blind(self.samples(face)) and blind(self.grid(triangles[k]))}

    def link(self, name):
        normals = self.shade()
        data = mesh(name, self.points, self.faces, self.flat, self.paint)
        data.normals_split_custom_set_from_vertices(normals)
        faces = self.faces
        if self.far:
            # Each corner of the faces kept takes the normal it has in the whole tree, wood and blossom included,
            # whose normals Blender works out from the faces round them.
            corners = [[tuple(data.corner_normals[loop].vector) for loop in face.loop_indices] for face in data.polygons]
            hidden = self.hidden(data)
            bpy.data.meshes.remove(data)
            kept = [k for k in range(len(faces)) if k not in hidden]
            used = sorted({i for k in kept for i in faces[k]})
            renumber = {old: new for new, old in enumerate(used)}
            faces = [tuple(renumber[i] for i in faces[k]) for k in kept]
            data = mesh(name, [self.points[i] for i in used], faces, [self.flat[k] for k in kept], [self.paint[i] for i in used])
            data.normals_split_custom_set([normal for k in kept for normal in corners[k]])
        bpy.context.collection.objects.link(bpy.data.objects.new(name, data))
        print(f"[trees] {name} tris={sum(len(face) - 2 for face in faces)}")


def mesh(name, points, faces, flat, paint):
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(p) for p in points], [], faces)
    for face, sharp in zip(data.polygons, flat):
        face.use_smooth = not sharp
    colors = data.color_attributes.new(name="Paint", type="FLOAT_COLOR", domain="POINT")
    for swatch, colour in zip(colors.data, paint):
        swatch.color = colour
    data.color_attributes.active_color = colors
    data.update()
    return data


# Builds every (name, tree) pair into one file: a mesh a tree, named for its variant and look.
def export(name, trees):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for mesh, tree in trees:
        tree.link(mesh)
    bpy.ops.export_scene.gltf(
        filepath=str(Path(os.environ["TREE_GLBS"]) / f"{name}.glb"),
        export_format="GLB",
        export_vertex_color="ACTIVE",
        export_active_vertex_color_when_no_material=True,
        export_materials="NONE",
    )


__all__ = ["Tree", "Vector", "UP", "along", "bough", "direction", "export", "heading_at", "linear", "mix", "rgb",
           "acos", "cos", "pi", "sin", "sqrt", "tau"]
