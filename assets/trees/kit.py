import os
import random
from math import cos, pi, sin, sqrt, tau
from pathlib import Path

import bpy
from mathutils import Matrix, Vector
from tree_atlas import uv, write_atlas

UP = Vector((0, 0, 1))
ATLAS = "/tmp/tree-atlas.png"


def rgb(hex_color):
    return tuple(int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4))


def linear(color):
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in color)


def mix(a, b, t):
    t = min(1, max(0, t))
    return tuple(x + (y - x) * t for x, y in zip(a, b))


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


# Balls to shape leaf masses from, by how many triangles they spend: 20 and 32.
BALLS = {0: _icosphere(0), 1: _octasphere()}
BARK = [linear(rgb(c)) for c in ("4a4038", "6e645a", "918a7e")]

# One tree: wood painted in its own colours and foliage painted as light and shade for the game to tint. A vertex's
# colour alpha says which it is: 0 keeps the colour as painted, 1 is multiplied by twice the tree's leaf colour. Every
# part is drawn through the tree atlas: bark wrapped round the wood, leaf sprays on cards cut out by the atlas's alpha
# and a mass of leaves on the closed lobes inside a crown.
class Tree:
    def __init__(self, seed):
        self.random = random.Random(seed)
        self.points = []
        self.uvs = []
        self.faces = []
        self.flat = []
        self.paint = []
        self.leaves = []
        self.lobes = []

    def _add(self, points, faces, paint, flat, uvs):
        offset = len(self.points)
        self.points += points
        self.uvs += uvs
        self.faces += [tuple(i + offset for i in face) for face in faces]
        self.flat += [flat] * len(faces)
        self.paint += paint
        return offset

    # A limb of `sides` round `path`, open at its start and closed to a point where its last radius is 0. Its foot
    # swells by `flare` into `roots` buttresses. The bark wraps round it once a metre of girth, running up the atlas's
    # strip with the height.
    def limb(self, path, radii, sides=5, bark=BARK, flare=0, roots=0):
        points, faces, paint, uvs = [], [], [], []
        low, high = path[0].z, max(path[-1].z, path[0].z + .01)
        tangent = (path[1] - path[0]).normalized()
        across = tangent.cross(Vector((0, 1, 0)) if abs(tangent.y) < .9 else Vector((1, 0, 0))).normalized()
        twist = self.random.random() * tau
        wraps = min(1, max(.25, tau * radii[0]))
        rings = []
        for k, (point, radius) in enumerate(zip(path, radii)):
            if k:
                tangent = (path[min(k + 1, len(path) - 1)] - path[k - 1]).normalized()
                across = (across - tangent * across.dot(tangent)).normalized()
            side = tangent.cross(across)
            up = min(1, max(0, point.z / 5.5))
            if radius == 0:
                rings.append([len(points)])
                points.append(point)
                paint.append((*mix(bark[1], bark[2], .7), 0))
                uvs.append(uv("bark", wraps / 2, up))
                continue
            ring = []
            swell = (1, .3)[k] if k < 2 else 0
            jitter = [(self.random.random(), self.random.random()) for _ in range(sides)]
            for i in range(sides + 1):
                angle = twist + tau * i / sides
                buttress = roots and max(0, cos(roots * (angle - twist))) ** 2
                width = radius * (1 + swell * flare * (.5 + buttress + .3 * jitter[i % sides][0]))
                ring.append(len(points))
                points.append(point + width * (cos(angle) * across + sin(angle) * side))
                rise = (point.z - low) / (high - low)
                tone = .25 + .5 * rise + .28 * cos(angle + 1.1) + .12 * (jitter[i % sides][1] - .5)
                paint.append((*(mix(bark[0], bark[1], tone * 2) if tone < .5 else mix(bark[1], bark[2], tone * 2 - 1)), 0))
                uvs.append(uv("bark", wraps * i / sides, up))
            rings.append(ring)
        for lower, upper in zip(rings, rings[1:]):
            for i in range(sides):
                if len(upper) == 1:
                    faces.append((lower[i], lower[i + 1], upper[0]))
                else:
                    faces.append((lower[i], lower[i + 1], upper[i + 1], upper[i]))
        self._add(points, faces, paint, False, uvs)

    # A lobe of leaves deep in a crown: a lumpy ball of `detail` squashed to `radii`, drawn as a mass of leaves. Its
    # paint and its normals are settled in `shade`, once every lobe is known.
    def puff(self, centre, radii, detail=1, tone=0, hue=(1, 1, 1), lump=.07):
        ball, faces = BALLS[detail]
        spin = Matrix.Rotation(self.random.random() * tau, 3, "Z") @ Matrix.Rotation(self.random.random() * .5, 3, "X")
        size = Vector(radii) if hasattr(radii, "__len__") else Vector((radii, radii, radii * .82))
        centre = Vector(centre)
        points, uvs = [], []
        for p in ball:
            out = spin @ p
            reach = 1 + lump * (self.random.random() * 2 - 1)
            points.append(centre + Vector((out.x * size.x, out.y * size.y, out.z * size.z)) * reach)
            uvs.append(uv("mass", .5 + .45 * out.x, .5 + .45 * out.y))
        offset = self._add(points, faces, [None] * len(points), False, uvs)
        lobe = len(self.lobes)
        self.lobes.append((centre, size))
        self.leaves += [(offset + i, lobe, tone - .12, hue) for i in range(len(points))]

    # The dense middle of a conifer: a closed cone of `sides` round `path` with its `radii`, drawn as a mass of
    # foliage in deep shade.
    def spire(self, path, radii, sides):
        points, faces, uvs = [path[0]], [], [uv("mass", .5, 0)]
        for k, (point, radius) in enumerate(zip(path, radii)):
            for i in range(sides if radius else 1):
                angle = tau * i / sides + k
                points.append(point + Vector((cos(angle), sin(angle), 0)) * radius)
                uvs.append(uv("mass", i / sides, k / (len(path) - 1)))
        rings = [[1 + k * sides + i for i in range(sides)] for k in range(len(path) - 1)] + [[len(points) - 1]]
        faces += [(0, rings[0][(i + 1) % sides], rings[0][i]) for i in range(sides)]
        for lower, upper in zip(rings, rings[1:]):
            for i in range(sides):
                j = (i + 1) % sides
                faces.append((lower[i], lower[j], upper[0]) if len(upper) == 1 else (lower[i], lower[j], upper[j], upper[i]))
        offset = self._add(points, faces, [None] * len(points), False, uvs)
        self.leaves += [(offset + i, "card", -.22, (1, 1, 1)) for i in range(len(points))]

    # A card `length` long and `width` wide rising from `base` along `axis`, facing `face`, showing the atlas's `cell`.
    # Foliage is shaded in `shade` and tinted by the game; a `colour` paints it as it is, as blossom and bare twigs are.
    def card(self, base, axis, face, length, width, cell, tone=0, hue=(1, 1, 1), colour=None, normal=None):
        axis = Vector(axis).normalized()
        side = Vector(face).cross(axis)
        if side.length < 1e-4:
            side = axis.orthogonal()
        side = side.normalized() * width / 2
        top = Vector(base) + axis * length
        points = [Vector(base) - side, Vector(base) + side, top + side, top - side]
        # A card's texture coordinates run one atlas width over, where the atlas repeats, so the game can tell a card
        # from the solid parts and fade it out as it turns edge on.
        uvs = [(u + 1, v) for u, v in (uv(cell, s, t) for s, t in ((0, 0), (1, 0), (1, 1), (0, 1)))]
        if colour:
            paint = [(*mix(colour, (1, 1, 1), .1 * t), 0) for t in (0, 0, 1, 1)]
            self._add(points, [(0, 1, 2, 3)], paint, False, uvs)
            return
        offset = self._add(points, [(0, 1, 2, 3)], [None] * 4, False, uvs)
        self.leaves += [(offset + i, normal or "card", tone + (.05 if i > 1 else -.05), hue) for i in range(4)]

    # A small part in one colour of its own that the season does not tint, such as an apple.
    def bead(self, centre, radius, color, detail=0, flat=True):
        ball, faces = BALLS[detail]
        spin = Matrix.Rotation(self.random.random() * tau, 3, "Z") @ Matrix.Rotation(self.random.random() * 3, 3, "X")
        points, paint = [], []
        for p in ball:
            out = spin @ p
            points.append(Vector(centre) + out * radius * (1 + .12 * (self.random.random() * 2 - 1)))
            paint.append((*mix(color, (1, 1, 1), .18 * out.z + .05), 0))
        self._add(points, faces, paint, flat, [uv("solid", .5, .5)] * len(points))

    # Paints the foliage as light falling through the crown: lighter and warmer towards its top and outer surface,
    # darker and cooler deep inside it, underneath and in the creases where lobes meet, each card a little off its
    # neighbours. Stored at half strength, as the game doubles it. Normals lean out of the whole crown, so it shades as
    # one soft mass with its own sprays catching the light at its edge.
    def shade(self):
        normals = [(0, 0, 0)] * len(self.points)
        if not self.leaves:
            return normals
        crown = [self.points[i] for i, *_ in self.leaves]
        low = Vector([min(p[k] for p in crown) for k in range(3)])
        high = Vector([max(p[k] for p in crown) for k in range(3)])
        centre, radii = (low + high) / 2, Vector([max(.3, v) for v in (high - low) / 2])
        for index, kind, tone, hue in self.leaves:
            point = self.points[index]
            away = Vector([(point - centre)[k] / radii[k] for k in range(3)])
            depth = away.length
            outward = Vector([away[k] / radii[k] for k in range(3)]).normalized()
            crease = 0
            if isinstance(kind, Vector):
                normal = kind
            elif kind == "card":
                normal = (outward * .75 + UP * .25).normalized()
            else:
                normal = ((point - self.lobes[kind][0]).normalized() * .5 + outward * .5).normalized()
                for other, (at, size) in enumerate(self.lobes):
                    if other != kind:
                        gap = point - at
                        near = Vector((gap.x / size.x, gap.y / size.y, gap.z / size.z)).length
                        crease = max(crease, min(1, max(0, (1.45 - near) / .6)))
            normals[index] = tuple(normal)
            rise = (point.z - low.z) / max(high.z - low.z, .01)
            light = (.62 + .48 * rise ** .9 + .16 * normal.z + .36 * min(.4, max(-.5, depth - .7)) - .2 * crease + tone
                     + .06 * (self.random.random() - .5))
            warm = min(1, max(0, (light - .55) / .75))
            wash = mix((.8, .98, 1.2), (1.16, 1.03, .7), warm)
            self.paint[index] = (*(min(1, max(0, light * w * h / 2)) for w, h in zip(wash, hue)), 1)
        return normals

    def link(self, name, material):
        normals = self.shade()
        data = mesh(name, self.points, self.faces, self.flat, self.paint, self.uvs)
        data.normals_split_custom_set_from_vertices(normals)
        data.materials.append(material)
        bpy.context.collection.objects.link(bpy.data.objects.new(name, data))
        reach = max((p.x * p.x + p.y * p.y) ** .5 for p in self.points)
        top = max(p.z for p in self.points)
        print(f"[trees] {name} tris={sum(len(face) - 2 for face in self.faces)} reach={reach:.2f} top={top:.2f}")


def mesh(name, points, faces, flat, paint, uvs):
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(p) for p in points], [], faces)
    layer = data.uv_layers.new(name="UVMap")
    for loop in data.loops:
        layer.data[loop.index].uv = uvs[loop.vertex_index]
    for face, sharp in zip(data.polygons, flat):
        face.use_smooth = not sharp
    colors = data.color_attributes.new(name="Paint", type="FLOAT_COLOR", domain="POINT")
    for swatch, colour in zip(colors.data, paint):
        swatch.color = colour
    data.color_attributes.active_color = colors
    data.update()
    return data


# The one material every tree is drawn with, which carries the atlas into the file: the game reads only its image.
def atlas_material():
    write_atlas(ATLAS)
    image = bpy.data.images.load(ATLAS)
    image.alpha_mode = "STRAIGHT"
    material = bpy.data.materials.new("tree")
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = image
    surface = nodes.get("Principled BSDF")
    links.new(texture.outputs["Color"], surface.inputs["Base Color"])
    clip = nodes.new("ShaderNodeMath")
    clip.operation = "ROUND"
    links.new(texture.outputs["Alpha"], clip.inputs[0])
    links.new(clip.outputs[0], surface.inputs["Alpha"])
    return material


# Builds every (name, tree) pair into one file: a mesh a tree, named for its variant and look.
def export(name, trees):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    material = atlas_material()
    for mesh, tree in trees:
        tree.link(mesh, material)
    bpy.ops.export_scene.gltf(
        filepath=str(Path(os.environ["TREE_GLBS"]) / f"{name}.glb"),
        export_format="GLB",
        export_vertex_color="ACTIVE",
    )


__all__ = ["Matrix", "Tree", "Vector", "UP", "export", "linear", "mix", "rgb", "cos", "pi", "sin", "sqrt", "tau"]
