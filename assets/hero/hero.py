import sys
from math import atan2, asin, cos, exp, pi, sin, tau
from pathlib import Path

import bmesh
import bpy
from mathutils import Quaternion, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).parents[1] / "visitors"))
from sculpt import blend, pigment, rgb, shade

# The gardener in the frame the game poses him in: x to his left, y up, z forward, standing on y = 0 with his arms a
# little out from his sides, as the skeleton's rest pose has them. Blender's frame is (x, -z, y).
skin, lip, hair_ink, beard_ink, white, iris, ink = map(rgb, ("b47e57", "8c5446", "1a1412", "231a16", "efe9e0", "3b2416", "0d0907"))
steel, steel_dark, strap, watch_face = map(rgb, ("5d8f7b", "4c7a68", "2b2724", "d9d4cb"))

BONES = [
    ("root", None, (0, 0, 0)),
    ("hips", "root", (0, .8, 0)),
    ("neck", "hips", (0, .415, -.012)),
    ("head", "neck", (0, .06, .004)),
    ("eyes", "head", (0, .0985, .088)),
    *[bone for side in (1, -1) for bone in (
        (f"arm{side}", "hips", (side * .17, .365, -.008)),
        (f"forearm{side}", f"arm{side}", (side * .072, -.234, 0)),
        (f"hand{side}", f"forearm{side}", (side * .064, -.205, 0)),
        (f"thigh{side}", "hips", (side * .085, -.03, 0)),
        (f"shin{side}", f"thigh{side}", (0, -.37, 0)),
        (f"foot{side}", f"shin{side}", (0, -.335, 0)),
    )],
    ("fingers-1", "hand-1", (-.023, -.071, 0)),
    ("can", "hand-1", (-.005, -.068, 0)),
]
JOINT = {}
for name, parent, offset in BONES:
    JOINT[name] = Vector(offset) + (JOINT[parent] if parent else Vector())

OUTFITS = {
    "Everyday": dict(top="6b7550", pants="2e3a55", hem=.745, sleeve=.21, shoe="sneaker", cuff=.085, buttons=3, trim="e3dccb"),
    "Weekend": dict(top="34497a", pants="c9b48d", hem=.6, sleeve=.36, shoe="sandal", cuff=.12, buttons=4, trim="e8dcc1"),
    "Gardening": dict(top="9b9d9f", pants="5d5a47", hem=.76, sleeve=.17, shoe="boot", cuff=.15, over="8a4334", cargo=True),
}


def blender(p):
    x, y, z = p
    return Vector((x, -z, y))


def game(v):
    return Vector((v.x, v.z, -v.y))


def smooth(low, high, x):
    t = min(1, max(0, (x - low) / (high - low)))
    return t * t * (3 - 2 * t)


def arm_axis(side):
    return (JOINT[f"forearm{side}"] - JOINT[f"arm{side}"]).normalized()


def along_arm(side, distance, forward=0, out=0):
    axis = arm_axis(side)
    return JOINT[f"arm{side}"] + axis * distance + Vector((0, 0, forward)) + Vector((-axis.y, axis.x, 0)) * (out * side)


# Each mass is cast from a metaball field, so its forms flow into each other as flesh and cloth do.
SURFACE = .575


class Field:
    def __init__(self, name, resolution):
        self.name = name
        self.data = bpy.data.metaballs.new(name)
        self.data.resolution = resolution
        self.data.threshold = .6

    def ellipsoid(self, center, radii, stiffness=2, negative=False, turn=None):
        element = self.data.elements.new(type="ELLIPSOID")
        element.co = blender(center)
        element.radius = 1 / SURFACE
        element.size_x, element.size_y, element.size_z = radii[0], radii[2], radii[1]
        element.stiffness = stiffness
        element.use_negative = negative
        if turn:
            element.rotation = Quaternion(blender(turn[0]), turn[1])
        return self

    def capsule(self, start, end, radius, stiffness=2):
        a, b = blender(start), blender(end)
        element = self.data.elements.new(type="CAPSULE")
        element.co = (a + b) / 2
        element.radius = radius / SURFACE
        element.size_x = (b - a).length / 2
        element.rotation = Vector((1, 0, 0)).rotation_difference((b - a).normalized())
        element.stiffness = stiffness
        return self

    def limb(self, start, end, radii, stiffness=2):
        # A tapering run of capsules from `start` to `end`, one radius per joint between them.
        start, end = Vector(start), Vector(end)
        steps = len(radii) - 1
        for k in range(steps):
            self.capsule(start.lerp(end, k / steps), start.lerp(end, (k + 1) / steps), (radii[k] + radii[k + 1]) / 2, stiffness)
        return self

    def cast(self):
        body = bpy.data.objects.new(f"{self.name} field", self.data)
        bpy.context.collection.objects.link(body)
        depsgraph = bpy.context.evaluated_depsgraph_get()
        data = bpy.data.meshes.new_from_object(body.evaluated_get(depsgraph))
        bpy.data.objects.remove(body)
        bpy.data.metaballs.remove(self.data)
        part = bpy.data.objects.new(self.name, data)
        bpy.context.collection.objects.link(part)
        apply(part, "WELD", merge_threshold=.0004)
        return part


def apply(part, kind, **settings):
    bpy.context.view_layer.objects.active = part
    modifier = part.modifiers.new(kind, kind)
    for key, value in settings.items():
        setattr(modifier, key, value)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def slim(part, faces, detail=None, symmetric=True, relax=2):
    # Down to `faces` triangles, keeping more of them where `detail` (0 to 1 over a point in the game's frame) is high.
    if detail:
        group = part.vertex_groups.new(name="Detail")
        for vertex in part.data.vertices:
            group.add([vertex.index], .08 * min(1, detail(game(vertex.co))), "REPLACE")
    settings = dict(ratio=min(1, faces / sum(len(face.vertices) - 2 for face in part.data.polygons)), use_collapse_triangulate=True, use_symmetry=symmetric, symmetry_axis="X")
    if detail:
        settings.update(vertex_group="Detail", vertex_group_factor=.12, invert_vertex_group=True)
    apply(part, "DECIMATE", **settings)
    part.vertex_groups.clear()
    if relax:
        apply(part, "SMOOTH", factor=.5, iterations=relax)
    return part


def cut(part, at, normal):
    # Slices away everything on the `normal` side of the plane through `at`, leaving an open edge.
    mesh = bmesh.new()
    mesh.from_mesh(part.data)
    bmesh.ops.bisect_plane(mesh, geom=mesh.verts[:] + mesh.edges[:] + mesh.faces[:], plane_co=blender(at),
                           plane_no=blender(normal).normalized(), clear_outer=True)
    mesh.to_mesh(part.data)
    mesh.free()
    return part


def loops(part):
    # The open edges of `part`, each a ring of points in the game's frame.
    mesh = bmesh.new()
    mesh.from_mesh(part.data)
    edges = {edge for edge in mesh.edges if edge.is_boundary}
    rings = []
    while edges:
        edge = min(edges, key=lambda e: e.index)
        edges.remove(edge)
        ring = [edge.verts[0], edge.verts[1]]
        while True:
            onward = [e for e in ring[-1].link_edges if e in edges]
            if not onward:
                break
            edges.remove(onward[0])
            ring.append(onward[0].other_vert(ring[-1]))
        if ring[-1] is ring[0]:
            ring.pop()
        rings.append([game(v.co) for v in ring])
    mesh.free()
    # A cut can leave a pinhole beside the edge it made, which is no opening to hem.
    return [ring for ring in rings if len(ring) > 5]


def solid(name, points, faces, colors):
    data = bpy.data.meshes.new(name)
    data.from_pydata([blender(p) for p in points], [], faces)
    data.validate()
    part = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(part)
    layer = data.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain="POINT")
    swatches = colors if isinstance(colors, list) else [colors] * len(points)
    for swatch, color in zip(layer.data, swatches):
        swatch.color_srgb = (*color, 1)
    return part


def outward(part, toward=None):
    mesh = bmesh.new()
    mesh.from_mesh(part.data)
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    if toward and sum((face.normal.dot(blender(toward)) for face in mesh.faces)) < 0:
        bmesh.ops.reverse_faces(mesh, faces=mesh.faces)
    mesh.to_mesh(part.data)
    mesh.free()
    return part


def centre(ring):
    return sum(ring, Vector()) / len(ring)


def spaced(ring, gap):
    # The ring with no two neighbours closer than `gap`, and up to three times that apart where it runs straight: a cut
    # leaves slivers a rolled edge has no use for.
    kept = [ring[0]]
    heading = None
    for at in ring[1:]:
        reach = at - kept[-1]
        if reach.length >= 3 * gap or (reach.length >= gap and (heading is None or reach.angle(heading) > .22)):
            heading = reach
            kept.append(at)
    if len(kept) > 3 and (kept[-1] - kept[0]).length < gap:
        kept.pop()
    return kept


def cap(ring, toward, color, depth=.006):
    # A disc closing an open edge, set back inside it so the cloth reads as having an inside.
    ring = spaced(ring, .012)
    middle = centre(ring) - Vector(toward).normalized() * depth
    inner = [p.lerp(middle, .08) - Vector(toward).normalized() * depth * .6 for p in ring]
    count = len(ring)
    faces = [(k, (k + 1) % count, count) for k in range(count)]
    return outward(solid("Cap", [*inner, middle], faces, color), toward)


def tube(ring, radius, color, sides=6, flat=1.0, shift=Vector()):
    # A rolled edge along a ring: a cuff, a collar, a hem.
    ring = spaced(ring, 1.8 * radius)
    count = len(ring)
    middle = centre(ring)
    points, faces = [], []
    for k, at in enumerate(ring):
        along = (ring[(k + 1) % count] - ring[k - 1]).normalized()
        out = (at - middle)
        out = (out - along * out.dot(along)).normalized()
        up = along.cross(out).normalized()
        for s in range(sides):
            a = tau * s / sides
            points.append(at + shift + out * (radius * cos(a)) + up * (radius * flat * sin(a)))
    for k in range(count):
        for s in range(sides):
            a, b = k * sides + s, k * sides + (s + 1) % sides
            c, d = ((k + 1) % count) * sides + (s + 1) % sides, ((k + 1) % count) * sides + s
            faces.append((a, b, c, d))
    return outward(solid("Rim", points, faces, color))


def paint(part, pigment_at, mix=.35, wash=.012, shadow=.5):
    # Each vertex's colour, deepened where the surface folds in on itself and softened with its neighbours'.
    vertices = part.data.vertices
    near = [[] for _ in vertices]
    for edge in part.data.edges:
        a, b = edge.vertices
        near[a].append(b)
        near[b].append(a)
    hollow = []
    for i, vertex in enumerate(vertices):
        folds = [vertex.normal.dot((vertices[j].co - vertex.co).normalized()) for j in near[i] if vertices[j].co != vertex.co]
        hollow.append(sum(folds) / len(folds) if folds else 0)
    hollow = [(hollow[i] + sum(hollow[j] for j in near[i])) / (1 + len(near[i])) for i in range(len(vertices))]
    colors = []
    for i, vertex in enumerate(vertices):
        p = game(vertex.co)
        color = shade(pigment_at(p, game(vertex.normal)), p, wash)
        colors.append(blend(color, (0, 0, 0), shadow * smooth(.04, .5, hollow[i])))
    if mix:
        colors = [blend(colors[i], tuple(sum(colors[j][c] for j in near[i]) / len(near[i]) for c in range(3)), mix) if near[i] else colors[i]
                  for i in range(len(vertices))]
    layer = part.data.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain="POINT")
    for swatch, color in zip(layer.data, colors):
        swatch.color_srgb = (*color, 1)
    return part


def tree(part):
    mesh = bmesh.new()
    mesh.from_mesh(part.data)
    found = BVHTree.FromBMesh(mesh)
    mesh.free()
    return found


def surface(found, at, toward):
    where, normal, _, _ = found.ray_cast(blender(at), blender(toward).normalized())
    if where is None:
        raise ValueError(f"nothing on the gardener at {at}")
    return game(where), game(normal)


def disc(center, frame, radii, dome, colors, sides=16):
    # A domed ellipse in `frame` (across, up, out), rings of `colors` from its middle to its rim.
    across, up, out = frame
    points, faces, swatches = [center + out * dome], [], [colors[0]]
    rings = len(colors) - 1
    for r in range(1, rings + 1):
        t = r / rings
        for s in range(sides):
            a = tau * s / sides
            points.append(center + across * (radii[0] * t * cos(a)) + up * (radii[1] * t * sin(a)) + out * (dome * (1 - t * t)))
            swatches.append(colors[r])
    for s in range(sides):
        faces.append((0, 1 + s, 1 + (s + 1) % sides))
    for r in range(rings - 1):
        for s in range(sides):
            a, b = 1 + r * sides + s, 1 + r * sides + (s + 1) % sides
            faces.append((a, a + sides, b + sides, b))
    return points, faces, swatches


def stroke(found, path, widths, color, lift=.0015, toward=(0, 0, -1), sides=6):
    # A raised mark laid on the surface along `path` (points in front of it): a brow, a lip line, a placket.
    spine = [surface(found, p, toward) for p in path]
    points, faces = [], []
    for k, (at, normal) in enumerate(spine):
        along = (spine[min(k + 1, len(spine) - 1)][0] - spine[max(k - 1, 0)][0]).normalized()
        side = normal.cross(along).normalized()
        half, thick = widths[k]
        for s in range(sides):
            a = tau * s / sides
            points.append(at + normal * (lift + thick * max(0, sin(a)) - .002 * (sin(a) < 0)) + side * (half * cos(a)))
    for k in range(len(spine) - 1):
        for s in range(sides):
            a, b = k * sides + s, k * sides + (s + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    faces.append(tuple(range(sides)))
    faces.append(tuple(range((len(spine) - 1) * sides, len(spine) * sides)))
    return outward(solid("Stroke", points, faces, color))


def shell(source, cover, name, edge=.0015, skirt=.005):
    # A coat over part of `source`, cut along the line where `cover` (how far inside the coat a point is, 0 to 1, and
    # the coat's thickness there) crosses a half, and turned down into the skin all along that edge.
    at = [game(vertex.co) for vertex in source.data.vertices]
    normals = [game(vertex.normal) for vertex in source.data.vertices]
    found = [cover(p) for p in at]
    points, sunk, index, faces = [], [], {}, []

    def corner(a, b=None):
        key = (a, b) if b is None or a < b else (b, a)
        if key not in index:
            index[key] = len(points)
            if b is None:
                inside, thick = found[a]
                points.append(at[a] + normals[a] * (edge + thick * smooth(.5, 1, inside)))
                sunk.append(at[a] - normals[a] * skirt)
            else:
                out, t, step = (a, b) if found[a][0] < .5 else (b, a), .5, .25
                for _ in range(10):
                    t += step if cover(at[out[0]].lerp(at[out[1]], t))[0] < .5 else -step
                    step /= 2
                normal = normals[out[0]].lerp(normals[out[1]], t).normalized()
                points.append(at[out[0]].lerp(at[out[1]], t) + normal * edge)
                sunk.append(at[out[0]].lerp(at[out[1]], t) - normal * skirt)
        return index[key]

    for polygon in source.data.polygons:
        ring, kept = list(polygon.vertices), []
        for a, b in zip(ring, [*ring[1:], ring[0]]):
            if found[a][0] >= .5:
                kept.append(corner(a))
            if (found[a][0] >= .5) != (found[b][0] >= .5):
                kept.append(corner(a, b))
        if len(kept) > 2:
            faces.append(tuple(kept))
    edges = {(a, b) for face in faces for a, b in zip(face, [*face[1:], face[0]])}
    low = {}
    for a, b in sorted(edges):
        if (b, a) not in edges:
            for k in (a, b):
                low.setdefault(k, len(points) + len(low))
            faces.append((b, a, low[a], low[b]))
    part = solid(name, [*points, *[sunk[k] for k in low]], faces, (0, 0, 0))
    part.data.color_attributes.remove(part.data.color_attributes[0])
    return part


def bare(part, cover):
    # Takes away the skin that lies wholly under a coat.
    mesh = bmesh.new()
    mesh.from_mesh(part.data)
    bmesh.ops.delete(mesh, geom=[face for face in mesh.faces if all(cover(game(v.co))[0] >= .5 for v in face.verts)], context="FACES")
    mesh.to_mesh(part.data)
    mesh.free()
    return part


EYE = Vector((.031, 1.378, 0))
CROWN = Vector((0, 1.405, -.012))
EAR = Vector((.0765, 1.369, -.017))


def head_field():
    field = Field("Head", .0028)
    field.ellipsoid(CROWN, (.073, .072, .09))
    field.ellipsoid((0, 1.345, .016), (.058, .066, .064))
    field.ellipsoid((0, 1.291, .059), (.024, .019, .022))
    field.capsule((0, 1.385, .078), (0, 1.356, .09), .0085)
    field.ellipsoid((0, 1.35, .092), (.0115, .0095, .0115))
    field.ellipsoid((0, 1.3188, .0772), (.0175, .0046, .007))
    field.ellipsoid((0, 1.3105, .0778), (.0155, .0062, .0082))
    field.ellipsoid((0, 1.3015, .0875), (.012, .003, .005), negative=True)
    for side in (1, -1):
        field.ellipsoid((side * .028, 1.318, .011), (.0255, .033, .041))
        field.ellipsoid((side * .037, 1.356, .047), (.017, .0155, .018))
        field.ellipsoid((side * .028, 1.398, .069), (.024, .01, .013))
        field.ellipsoid((side * .012, 1.3455, .084), (.007, .0065, .008))
        field.ellipsoid((side * EYE.x, EYE.y, .086), (.017, .0105, .012), negative=True)
    field.capsule((0, 1.15, -.016), (0, 1.31, -.006), .041)
    return field.cast()


def near_ear(p):
    return smooth(1.2, .9, (((p.y - EAR.y) / .033) ** 2 + ((p.z - EAR.z) / .022) ** 2) ** .5) * smooth(.056, .064, abs(p.x))


def ear(side):
    # The ear as its own form, standing out from the head toward its back edge: the rim curling round from the top, the
    # fold inside it, the bowl those two leave, the tragus in front of the bowl and the lobe.
    back = Vector((side * sin(.44), 0, -cos(.44)))
    up = Vector((0, cos(.2), -sin(.2)))
    up = (up - back * up.dot(back)).normalized()
    out = back.cross(up) * side
    wide, tall = .0125, .0235

    def height(s, t, r, a):
        rim = smooth(-1.5, -.9, a) * smooth(2.9, 2.3, a)
        form = .0012 + .005 * rim * exp(-((r - .85) / .13) ** 2)
        form += .0024 * smooth(-1.2, -.6, a) * smooth(1.9, 1.3, a) * exp(-((r - .44) / .12) ** 2)
        form -= .0014 * rim * exp(-((r - .65) / .08) ** 2)
        form -= .0034 * exp(-((s + .0015) / .0042) ** 2 - ((t + .003) / .0085) ** 2)
        form += .004 * exp(-((s + .0088) / .003) ** 2 - ((t + .0025) / .0045) ** 2)
        form += .0016 * exp(-(s / .006) ** 2 - ((t + .0195) / .006) ** 2)
        return form * (1 - r ** 4) ** .5

    def sunk(s, t, r, a):
        # Its back, which runs into the head along the front half.
        return -(.004 + .012 * smooth(.5, -.7, s / wide)) * (1 - r ** 4) ** .5

    middle = Vector((side * EAR.x, EAR.y, EAR.z))
    rings, sides = (.25, .46, .64, .78, .9, 1), 18
    points, faces, at = [middle + out * height(0, 0, 0, 0)], [], [(0, 0)]
    for lift, radii in ((height, rings), (sunk, (.75, .4))):
        for r in radii:
            for k in range(sides):
                a = tau * k / sides - pi
                s, t = wide * r * cos(a) * (1 + .16 * sin(a)), tall * r * sin(a)
                points.append(middle + back * s + up * t + out * lift(s, t, r, a))
                at.append((s, t))
    behind = 1 + len(rings) * sides
    points.append(middle - out * .012)
    at.append((0, 0))
    faces.extend((0, 1 + k, 1 + (k + 1) % sides) for k in range(sides))
    last = 1 + (len(rings) - 1) * sides
    for row in range(len(rings) - 1):
        for k in range(sides):
            a, b = 1 + row * sides + k, 1 + row * sides + (k + 1) % sides
            faces.append((a, a + sides, b + sides, b))
    for k in range(sides):
        n = (k + 1) % sides
        faces.append((last + k, behind + k, behind + n, last + n))
        faces.append((behind + k, behind + sides + k, behind + sides + n, behind + n))
        faces.append((behind + sides + k, len(points) - 1, behind + sides + n))
    part = outward(solid("Ear", points, faces, skin))
    part.data.color_attributes.remove(part.data.color_attributes[0])
    where = {tuple(round(c, 6) for c in blender(p)): st for p, st in zip(points, at)}

    def pigment_at(p, normal):
        s, t = where[tuple(round(c, 6) for c in blender(p))]
        bowl = exp(-((s + .0015) / .005) ** 2 - ((t + .003) / .01) ** 2) * smooth(-.2, .3, normal.dot(out))
        return blend(blend(skin, rgb("a96c4e"), .4), rgb("6f4532"), .6 * bowl)
    return paint(part, pigment_at, mix=.2, wash=.004, shadow=.55)


def edge_of(inside):
    return 4 * inside * (1 - inside)


def face_detail(p):
    face = smooth(.0, .05, p.z) * smooth(1.27, 1.3, p.y) * smooth(1.44, 1.41, p.y)
    jaw = smooth(1.22, 1.26, p.y) * smooth(1.34, 1.3, p.y) * smooth(-.07, -.03, p.z)
    return max(face, .6 * jaw, .7 * edge_of(beard_cover(p)[0]), .3 * smooth(1.3, 1.36, p.y) * (1 - smooth(.5, .9, hair_cover(p)[0])))


def complexion(p, normal):
    across = abs(p.x)
    color = blend(skin, rgb("3d2c22"), .55 * smooth(0, .5, hair_cover(p)[0]))
    upper, lower = 1.3262 - 16 * across * across - .0016 * exp(-(across / .0035) ** 2), 1.305 + 16 * across * across
    lips = smooth(-.0012, .0012, upper - p.y) * smooth(-.0012, .0012, p.y - lower) * smooth(.023, .019, across) * smooth(.066, .074, p.z)
    # The upper lip, turned to the light, is the deeper of the two.
    color = blend(color, blend(lip, rgb("6a3a2e"), .45 * smooth(-.001, .001, p.y - 1.3145 - 11 * across * across)), .85 * lips)
    cheek = exp(-((across - .04) / .016) ** 2 - ((p.y - 1.35) / .014) ** 2) * smooth(.03, .05, p.z)
    color = blend(color, rgb("b9765a"), .3 * cheek)
    socket = exp(-((across - EYE.x) / .02) ** 2 - ((p.y - EYE.y) / .012) ** 2) * smooth(.05, .07, p.z)
    color = blend(color, rgb("8f5f41"), .45 * socket)
    under = smooth(1.275, 1.262, p.y) * smooth(-.03, .02, p.z) * smooth(1.2, 1.24, p.y)
    color = blend(color, rgb("7d5238"), .5 * under)
    color = blend(color, rgb("a96c4e"), .5 * near_ear(p) * smooth(.07, .08, across))
    nostril = exp(-((across - .0075) / .0035) ** 2 - ((p.y - 1.3395) / .003) ** 2) * smooth(.085, .092, p.z)
    return blend(color, rgb("6b4330"), .6 * nostril)


# His hairline as the angle it stands above the crown's level, round the head from the brow to the nape: down in front
# of each ear as a sideburn, up over the ear and down again behind it.
HAIRLINE = ((0, .46), (.3, .47), (.62, .55), (.86, .49), (1.0, .28), (1.1, -.4), (1.27, -.46), (1.4, .2), (1.75, .12), (1.98, -.5), (2.3, -.9), (2.8, -1.04), (pi, -1.07))


def hair_cover(p):
    u = (p - CROWN).normalized()
    rise = asin(max(-1, min(1, u.y)))
    turn = atan2(abs(u.x), u.z)
    line = table(HAIRLINE, turn) + (.022 * sin(5 * atan2(u.x, u.z) + .7) + .012 * sin(12 * atan2(u.x, u.z))) * smooth(1, .8, turn)
    soft = .03 + .09 * smooth(1.8, 2.5, turn)
    inside = smooth(line - soft, line + soft, rise) * (1 - near_ear(p))
    top = smooth(.25, .9, rise)
    front = smooth(1.2, .2, turn) * smooth(.25, .75, rise)
    thick = .005 + .018 * top + .01 * front * (1 - .3 * smooth(.02, -.04, p.x)) + .004 * smooth(1.9, 2.6, turn) * (1 - top)
    ridge, full = lock(p)
    return inside, max(.0025, thick * smooth(line, line + .5, rise) ** .5 + .012 * (ridge - .6) * full * (.6 + .4 * top))


WHORL = Vector((.03, 0, -.04))
LOCKS = 14


def lock(p):
    # His hair grows out from a whorl behind the crown and a little round it, in locks that widen as they spread: how
    # far `p` is up the nearest lock from the furrows either side of it (0 to 1), and how full that lock is there.
    across, back = p.x - WHORL.x, p.z - WHORL.z
    flat = (across * across + back * back) ** .5
    reach = flat + max(0, CROWN.y + .06 - p.y)
    turn = (atan2(across, back) + 3.4 * reach) * LOCKS / tau
    full = .8 + .2 * sin(41 * reach + 2.3 * (int(turn // 1) % LOCKS))
    fork = smooth(.055, .11, reach)
    return abs(sin(pi * turn)) ** .5 * (1 - .5 * fork) + abs(sin(2 * pi * turn)) ** .5 * .5 * fork, full * smooth(.012, .04, flat)


def hair_paint(p, normal):
    ridge, full = lock(p)
    return blend(blend(hair_ink, (0, 0, 0), .35 * smooth(.45, .1, ridge)), rgb("4a3729"), smooth(.55, 1, ridge) * full * smooth(-.3, .6, normal.y) * .75)


# The top of his beard as a height, round the face from the middle of the lip to the sideburn it runs up into.
CHEEK = ((0, 1.3), (.25, 1.305), (.42, 1.318), (.7, 1.322), (.9, 1.33), (1.0, 1.352), (1.07, 1.41))


def beard_cover(p):
    # A short boxed beard: along the jaw and up in front of each ear to the sideburn, round the mouth and across the lip,
    # the cheeks and the lips left clear.
    across = abs(p.x)
    round_face = atan2(across, max(p.z, -.05) + .02)
    cheek_line = table(CHEEK, round_face)
    back = smooth(-.004, .004, p.z - table(((1.285, -.014), (1.325, -.004), (1.35, .005), (1.4, .005)), p.y))
    under = smooth(1.264, 1.274, p.y - .5 * max(0, .03 - p.z))
    jaw = smooth(cheek_line + .004, cheek_line - .004, p.y) * under * back * smooth(1.392, 1.38, p.y)
    lip_line = 1.3295 - 13 * across * across
    tash = smooth(.0075, .0035, abs(p.y - lip_line)) * smooth(.04, .034, across) * smooth(.06, .07, p.z)
    mouth = smooth(.0235, .0195, across) * smooth(1.2975, 1.3025, p.y) * smooth(.06, .07, p.z)
    inside = max(jaw * (1 - mouth), tash) * (1 - near_ear(p))
    return inside, .0035 + .003 * smooth(.04, 0, across) * smooth(1.305, 1.285, p.y)


def table(points, v):
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        if v <= x1:
            return y0 + (y1 - y0) * smooth(x0, x1, v)
    return points[-1][1]


def eye(found, side):
    # An almond eye sat in its socket: the white, a wide dark brown iris, the pupil and a catchlight, with the upper
    # lid and its lash line resting over the top of the iris. Each is its own layer, so they stay crisp however few
    # vertices they have.
    center, normal = surface(found, (side * EYE.x, EYE.y, 1), (0, 0, -1))
    out = (normal.lerp(Vector((0, 0, 1)), .65).normalized() + Vector((0, .24, 0))).normalized()
    across = Vector((0, 1, 0)).cross(out).normalized()
    up = out.cross(across).normalized()
    frame = (across, up, out)
    base = center + out * .002

    def settled(p, most):
        # `p`, turned back with the head toward the eye's outer corner, and brought down to stand no more than `most`
        # off the face where the face still falls away under it.
        outer = max(0, (p - base).dot(across) * side)
        p = p - out * (14 * outer * outer)
        hit, _ = surface(found, p + out * .03, -out)
        return p if (p - hit).dot(out) <= most else hit + out * most
    points, faces, colors = [], [], []
    for lift, at, radii, dome, swatches in (
        (0, (0, 0), (.0142, .0078), .003, [rgb("e6dfd4"), rgb("e6dfd4"), rgb("cfc5b8"), rgb("3a2a20")]),
        (.0031, (side * -.0006, .0008), (.0078, .0078), .0012, [iris, iris, rgb("24150d")]),
        (.0044, (side * -.0006, .0008), (.0034, .0034), .0004, [ink, ink]),
        (.005, (-.0028, .0026), (.0014, .0014), .0002, [white, white]),
    ):
        middle = base + out * lift + across * at[0] + up * at[1]
        ring_points, ring_faces, ring_colors = disc(middle, frame, radii, dome, swatches)
        start = len(points)
        if not lift:
            ring_points = [*[settled(p, 1) for p in ring_points[:17]], *[settled(p, .003) for p in ring_points[17:33]], *[settled(p, -.0008) for p in ring_points[33:]]]
        points.extend(ring_points)
        faces.extend(tuple(start + i for i in face) for face in ring_faces)
        colors.extend(ring_colors)
    lid = blend(skin, rgb("8f5f41"), .5)
    for k in range(11):
        s = k / 5 - 1
        lash, crease = .0062 - .0068 * s * s, .0114 - .0098 * s * s
        low, under = -.0058 + .0052 * s * s, -.0088 + .0078 * s * s
        for height, lift, color in ((lash - .0012, .0042, rgb("1c1410")), (lash + .0008, .0046, rgb("1c1410")), (lash + .0012, .0046, lid), (crease, .0005, lid),
                                    (under, .0003, lid), (low - .0006, .0038, lid), (low + .0006, .0036, rgb("6b4330"))):
            points.append(settled(base + across * (.0156 * s) + up * height + out * (lift - .002 * s * s), lift + (.0004 if lift < .001 else .0014)))
            colors.append(color)
    start = len(points) - 77
    faces.extend((start + 7 * k + r, start + 7 * k + 7 + r, start + 7 * k + 8 + r, start + 7 * k + 1 + r) for k in range(10) for r in (0, 1, 2, 4, 5))
    return outward(solid("Eye", points, faces, colors), out)


def brow(found, side):
    path = [(side * x, y, 1) for x, y in ((.0115, 1.4005), (.021, 1.4035), (.031, 1.4045), (.041, 1.403), (.05, 1.3995))]
    return stroke(found, path, [(.003, .002), (.0034, .0024), (.0033, .0024), (.0028, .002), (.0017, .0013)], hair_ink)


def mouth(found):
    path = [(x, 1.3145 + 11 * x * x, 1) for x in (-.019, -.015, -.01, -.005, 0, .005, .01, .015, .019)]
    return stroke(found, path, [(.0008, .0004), (.0014, .0007), *[(.0016, .0007)] * 5, (.0014, .0007), (.0008, .0004)], rgb("4a2a20"), lift=.0006)


# The head is sculpted at life size about the chin and set on the shoulders a little larger, as a stylised figure's is.
CHIN = Vector((0, 1.275, -.005))
SET = Vector((0, 1.255, -.005))
LARGER = 1.15


def head():
    face = slim(head_field(), 5500, face_detail)
    # The hair is cast on a head of its own, fine where the hair is, so it can carry its locks.
    crown = slim(head_field(), 4700, lambda p: smooth(.2, .5, hair_cover(p)[0]), relax=1)
    scalp, whiskers = shell(crown, hair_cover, "Hair"), shell(face, beard_cover, "Beard", edge=.002)
    bpy.data.objects.remove(crown)
    bare(face, hair_cover)
    paint(scalp, hair_paint, mix=.3, wash=.01, shadow=.35)
    paint(whiskers, lambda p, n: beard_ink, mix=0, wash=.012, shadow=.2)
    paint(face, complexion, mix=.3, wash=.006, shadow=.45)
    found = tree(face)
    features = [mouth(found), *[brow(found, side) for side in (1, -1)]]
    eyes = [eye(found, side) for side in (1, -1)]
    ears = [ear(side) for side in (1, -1)]
    for part in (face, scalp, whiskers, *features, *eyes, *ears):
        for vertex in part.data.vertices:
            vertex.co = blender(SET + (game(vertex.co) - CHIN) * LARGER)
    neck = JOINT["neck"].y

    def weigh(p):
        up = smooth(neck, JOINT["head"].y + .01, p.y)
        low = smooth(neck - .06, neck + .01, p.y)
        return {"hips": 1 - low, "neck": low * (1 - up), "head": up}

    rigid = lambda bone: (lambda p: {bone: 1})
    return ([(face, weigh), (scalp, rigid("head")), *[(part, rigid("head")) for part in (*features, *ears)], *[(part, rigid("eyes")) for part in eyes]],
            [(whiskers, rigid("head"))])


NECK = Vector((0, 1.25, -.014))


def torso_field(name, grow=0, long=False):
    field = Field(name, .006)
    field.ellipsoid((0, 1.07, -.004), (.142 + grow, .11, .088 + grow))
    field.ellipsoid((0, 1.19, -.02), (.08 + grow, .04 + grow, .06 + grow))
    for side in (1, -1):
        # The shoulder falls from the neck to the arm, and the sleeve hangs from under its end.
        field.limb((side * .04, 1.196, -.014), (side * .15, 1.166, -.01), (.04 + grow, .04 + grow, .037 + grow))
    field.ellipsoid((0, .93, -.002), (.118 + grow, .12, .08 + grow))
    if long:
        field.ellipsoid((0, .8, -.002), (.14 + grow, .13, .094))
        field.ellipsoid((0, .63, -.002), (.166 + grow, .14, .106))
    else:
        field.ellipsoid((0, .77, -.002), (.152 + grow, .11, .092 + grow))
    field.ellipsoid(NECK, (.062 + grow, .05, .056 + grow), negative=True)
    return field.cast()


def body_weights(p):
    return {"hips": 1}


def skirt_weights(p):
    low = smooth(.76, .64, p.y)
    left = smooth(-.03, .03, p.x)
    return {"hips": 1 - low * .7, "thigh1": low * .7 * left, "thigh-1": low * .7 * (1 - left)}


def arm_weights(side):
    shoulder, elbow, wrist = JOINT[f"arm{side}"], JOINT[f"forearm{side}"], JOINT[f"hand{side}"]
    axis = arm_axis(side)
    upper, lower = (elbow - shoulder).length, (wrist - shoulder).length

    def weigh(p):
        t = (p - shoulder).dot(axis)
        bend = smooth(upper - .035, upper + .035, t)
        hand = smooth(lower - .015, lower + .015, t)
        return {f"arm{side}": 1 - bend, f"forearm{side}": bend * (1 - hand), f"hand{side}": hand}
    return weigh


def leg_weights(p):
    side = 1 if p.x > 0 else -1
    hip = smooth(.8, .68, p.y - .5 * (abs(p.x) - .085))
    knee = smooth(JOINT["shin1"].y + .04, JOINT["shin1"].y - .04, p.y)
    ankle = smooth(JOINT["foot1"].y + .035, JOINT["foot1"].y - .005, p.y)
    if p.y > .66:
        hip *= .5 + .5 * smooth(.0, .03, abs(p.x))
    return {"hips": 1 - hip, f"thigh{side}": hip * (1 - knee), f"shin{side}": knee * (1 - ankle), f"foot{side}": ankle}


def cloth(color, hollow=None):
    # Cloth a shade deeper where it faces the ground, and inside whatever opening `hollow` marks.
    def pigment_at(p, normal):
        shaded = blend(color, (0, 0, 0), .1 * smooth(.2, -.9, normal.y))
        return blend(shaded, (0, 0, 0), .55 * hollow(p)) if hollow else shaded
    return pigment_at


def collar(found, color, radii, radius):
    ring = []
    for k in range(20):
        a = tau * k / 20
        at, _ = surface(found, (NECK.x + radii[0] * cos(a), 2, NECK.z + radii[1] * sin(a) * (1 if sin(a) > 0 else .8)), (0, -1, 0))
        ring.append(at + Vector((0, .003, 0)))
    return tube(ring, radius, color, flat=1.7)


def shirt(look):
    parts = []
    top = rgb(look["top"])
    long = look["hem"] < .7
    # Under the overshirt little of it shows.
    body = slim(torso_field("Shirt", long=long), 1300 if "over" in look else 1900)
    cut(body, (0, look["hem"], 0), (0, -1, 0))
    weigh = skirt_weights if long else body_weights
    for ring in loops(body):
        parts.append((tube(ring, .005, blend(top, (0, 0, 0), .1)), weigh))
        parts.append((cap(ring, (0, -1, 0), blend(top, (0, 0, 0), .6), .012), weigh))
    paint(body, cloth(top, lambda p: smooth(.064, .052, ((p.x - NECK.x) ** 2 + (p.z - NECK.z) ** 2) ** .5) * smooth(1.15, 1.19, p.y)))
    parts.append((body, weigh))
    found = tree(body)
    parts.append((collar(found, blend(top, (0, 0, 0), .12), (.068, .064), .0045), body_weights))
    if look.get("buttons"):
        count = look["buttons"]
        path = [(0, 1.172 - .034 * k, 1) for k in range(count + 1)]
        parts.append((stroke(found, path, [(.012, .0022)] * len(path), blend(top, (0, 0, 0), .14), lift=.0005), body_weights))
        for k in range(count):
            at, normal = surface(found, (0, 1.156 - .034 * k, 1), (0, 0, -1))
            across = Vector((1, 0, 0))
            points, faces, colors = disc(at + normal * .003, (across, normal.cross(across), normal), (.0048, .0048), .0022, [rgb(look["trim"])] * 3, 10)
            parts.append((solid("Button", points, faces, colors), body_weights))
    for side in (1, -1):
        parts.extend(sleeve(side, look["sleeve"], rgb(look.get("over", look["top"]))))
    return parts


def sleeve(side, length, color):
    field = Field("Sleeve", .006)
    field.ellipsoid(JOINT[f"arm{side}"] + Vector((side * -.006, -.012, 0)), (.041, .04, .043))
    field.limb(along_arm(side, .03), along_arm(side, length + .09), (.043, .043, .042, .042) if length < .3 else (.043, .043, .042, .041, .04, .039, .038, .038))
    part = slim(field.cast(), 420, symmetric=False)
    cut(part, along_arm(side, length), arm_axis(side))
    weigh = arm_weights(side)
    parts = []
    for ring in loops(part):
        parts.append((tube(ring, .0055, blend(color, (0, 0, 0), .1)), weigh))
        parts.append((cap(ring, arm_axis(side), blend(color, (0, 0, 0), .6), .014), weigh))
    paint(part, cloth(color))
    return [*parts, (part, weigh)]


ELBOW, WRIST = .245, .46


def arm(side, bare_from):
    field = Field("Arm", .004)
    if bare_from < ELBOW:
        field.limb(along_arm(side, bare_from - .025), along_arm(side, ELBOW), (.038, .038, .038))
        field.ellipsoid(along_arm(side, ELBOW + .035, 0, .003), (.034, .05, .036), turn=((0, 0, 1), side * .3))
        field.limb(along_arm(side, ELBOW + .03), along_arm(side, WRIST - .005), (.039, .036, .032, .028))
    else:
        field.limb(along_arm(side, bare_from - .04), along_arm(side, WRIST - .005), (.031, .028, .026))
    field.ellipsoid(along_arm(side, WRIST + .038, .004), (.0145, .038, .032), turn=((0, 0, 1), side * .3))
    if side > 0:
        field.limb(along_arm(side, WRIST + .02, .027, -.004), along_arm(side, WRIST + .078, .046, -.012), (.012, .0105, .0095))
    else:
        field.limb(along_arm(side, WRIST + .018, .024, -.004), along_arm(side, WRIST + .046, .035, -.014), (.012, .011))
    part = slim(field.cast(), 900, symmetric=False, relax=1)
    paint(part, lambda p, n: skin, shadow=.5)
    return [(part, arm_weights(side)), *fingers(side), *([] if side > 0 else [thumb(side)])]


def thumb(side):
    # The thumb of the hand that carries the can, brought round the handle in front of the first finger to meet the
    # fingers closing on it from the other side.
    path = [along_arm(side, WRIST + along, forward, out) for along, forward, out in
            ((.034, .03, -.009), (.054, .0375, -.019), (.073, .039, -.0245), (.089, .038, -.0225), (.098, .0365, -.0115))]
    return (sweep(path, (.0098, .0094, .0088, .008, .0062), blend(skin, (0, 0, 0), .07), 6, Vector((0, 0, 1))), arm_weights(side))


def fingers(side):
    # Four fingers hanging loosely curled from the knuckles. The hand that carries the can turns its own about them to
    # close on the handle.
    axis = arm_axis(side)
    palm = Vector((-axis.y, axis.x, 0)) * -side
    knuckles = Vector((-side * JOINT["fingers-1"].x, JOINT["fingers-1"].y, JOINT["fingers-1"].z))
    parts = []
    for forward, length in ((.024, .058), (.008, .066), (-.008, .061), (-.023, .048)):
        path = [knuckles + Vector((0, 0, forward)) - axis * .01]
        for bend, share in ((.1, .15), (.2, .4), (.7, .33), (1.2, .24)):
            path.append(path[-1] + (axis * cos(bend) + palm * sin(bend) + Vector((0, 0, forward * 4))) * (length * share))
        finger = sweep(path, (.0078, .0078, .0074, .0068, .0052), blend(skin, (0, 0, 0), .07), 6, Vector((0, 0, 1)))
        parts.append((finger, lambda p: {"fingers-1": 1} if side < 0 else {"hand1": 1}))
    return parts


def watch():
    side = 1
    at = along_arm(side, WRIST - .022)
    axis = arm_axis(side)
    out = Vector((-axis.y, axis.x, 0)) * side
    ring = [at + (out * cos(a) + Vector((0, 0, 1)) * sin(a)) * .0305 for a in (tau * k / 14 for k in range(14))]
    band = tube(ring, .0055, strap, flat=1.9)
    points, faces, colors = disc(at + out * .033, (Vector((0, 0, 1)), axis, out), (.012, .012), .003, [watch_face, watch_face, strap], 12)
    weigh = arm_weights(side)
    return [(band, weigh), (solid("Watch", points, faces, colors), weigh)]


def trousers(look):
    color = rgb(look["pants"])
    field = Field("Trousers", .006)
    field.ellipsoid((0, .82, -.004), (.112, .09, .078))
    # The seat runs smooth down to the fork, with no furrow up the front between the legs.
    field.ellipsoid((0, .752, .004), (.07, .07, .066))
    for side in (1, -1):
        x = side * .085
        field.limb((x * .92, .73, 0), (x, .42, .004), (.064, .064, .062, .06))
        field.limb((x, .42, .004), (x, look["cuff"] - .09, -.002), (.06, .058, .056, .055, .055, .055))
        if look.get("cargo"):
            field.ellipsoid((side * .14, .52, .0), (.016, .05, .042))
    part = slim(field.cast(), 2300)
    cut(part, (0, .86, 0), (0, 1, 0))
    cut(part, (0, look["cuff"], 0), (0, -1, 0))
    parts = []
    for ring in loops(part):
        if centre(ring).y < .5:
            parts.append((tube(ring, .0055, blend(color, (0, 0, 0), .1)), leg_weights))
            parts.append((cap(ring, (0, -1, 0), blend(color, (0, 0, 0), .65), .014), leg_weights))

    def pigment_at(p, normal):
        return blend(cloth(color)(p, normal), (0, 0, 0), .3 * smooth(look["hem"] - .05, look["hem"] + .01, p.y))
    paint(part, pigment_at)
    return [*parts, (part, leg_weights)]


def sole(ring, thickness, flare, color, weigh):
    # The slab a shoe stands on, drawn round the shoe's own outline.
    ring = spaced(ring, .008)
    middle = centre(ring)
    top = [p + (p - middle).normalized() * flare for p in ring]
    low = [Vector((p.x, p.y - thickness, p.z)) for p in top]
    count = len(ring)
    points = [*ring, *top, *low, Vector((middle.x, middle.y - thickness, middle.z))]
    faces = []
    for k in range(count):
        n = (k + 1) % count
        faces.append((k, n, count + n, count + k))
        faces.append((count + k, count + n, 2 * count + n, 2 * count + k))
        faces.append((2 * count + k, 2 * count + n, 3 * count))
    return (outward(solid("Sole", points, faces, color)), weigh)


def sandal(side):
    x = side * .085
    leather = rgb("744b2d")
    field = Field("Foot", .004)
    field.ellipsoid((x, .058, .078), (.042, .026, .072))
    field.ellipsoid((x, .055, -.022), (.034, .034, .042))
    field.limb((x, .05, -.01), (x, .2, -.002), (.036, .034, .037, .042))
    for k in range(5):
        field.ellipsoid((x - side * (.027 - .0135 * k), .048, .15 - .003 * k - .0018 * k * k), (.0095 - .0007 * k, .0095, .015 - .001 * k))
    foot = slim(field.cast(), 620, symmetric=False)
    cut(foot, (0, .036, 0), (0, -1, 0))
    paint(foot, lambda p, n: skin)
    found = tree(foot)
    outline = [Vector((x + (.052 - .012 * max(0, -sin(a))) * cos(a), .036, .045 + .128 * sin(a))) for a in (tau * k / 24 for k in range(24))]
    low = [Vector((p.x, .006, p.z)) for p in outline]
    points = [*outline, *low, Vector((x, .036, .045)), Vector((x, .006, .045))]
    faces = []
    for k in range(24):
        n = (k + 1) % 24
        faces.extend(((k, n, 24 + n, 24 + k), (k, n, 48), (24 + k, 24 + n, 49)))
    parts = [(outward(solid("Sole", points, faces, leather)), leg_weights), (foot, leg_weights)]
    for z, reach in ((.1, .033), (.03, .03)):
        path = [(x + reach * (k / 3), 1, z) for k in range(-3, 4)]
        parts.append((stroke(found, path, [(.011, .0035)] * 7, blend(leather, (0, 0, 0), .12), toward=(0, -1, 0)), leg_weights))
        for edge in (-1, 1):
            at, _ = surface(found, (x + edge * reach, 1, z), (0, -1, 0))
            post = [at + Vector((edge * .004, .002, 0)), Vector((x + edge * .046, .034, z))]
            parts.append((sweep(post, (.006, .006), blend(leather, (0, 0, 0), .12), 6), leg_weights))
    return parts


def shoe(side, tall):
    x = side * .085
    leather, tread, lace = (rgb("6e482d"), rgb("2f241d"), rgb("3a2a1f")) if tall else (rgb("f2f0eb"), rgb("c4bcae"), rgb("b9b4ab"))
    field = Field("Shoe", .004)
    field.ellipsoid((x, .046, .108), (.043, .03 if not tall else .036, .058))
    field.ellipsoid((x, .054, .03), (.042, .037, .07))
    field.ellipsoid((x, .06, -.036), (.039, .048, .042))
    field.limb((x, .07, -.018), (x, .2 if tall else .13, -.006), (.045, .046, .048) if tall else (.043, .041))
    upper = slim(field.cast(), 640, symmetric=False)
    cut(upper, (0, .024, 0), (0, -1, 0))
    cut(upper, (0, .185 if tall else .118, 0), (0, 1, 0))
    parts = []
    for ring in loops(upper):
        if centre(ring).y < .05:
            parts.append(sole(ring, .022 if tall else .016, .004, tread, leg_weights))
        else:
            parts.append((tube(ring, .006, blend(leather, (0, 0, 0), .15)), leg_weights))
            parts.append((cap(ring, (0, 1, 0), blend(leather, (0, 0, 0), .6), .02), leg_weights))

    def pigment_at(p, normal):
        toe = smooth(.115, .135, p.z) * (.18 if tall else 0)
        laces = smooth(.016, .008, abs(p.x - x)) * smooth(.03, .06, p.z) * smooth(.105, .08, p.z) * smooth(.06, .075, p.y)
        return blend(blend(leather, (0, 0, 0), toe), lace, .55 * laces)
    paint(upper, pigment_at, shadow=.4)
    return [*parts, (upper, leg_weights)]


def overshirt(look):
    color = rgb(look["over"])
    body = slim(torso_field("Overshirt", grow=.011), 1450)
    cut(body, (0, .75, 0), (0, -1, 0))
    mesh = bmesh.new()
    mesh.from_mesh(body.data)

    def front_at(y):
        return .026 + .045 * smooth(1.0, 1.2, y)

    def open_at(p):
        front = p.z > 0 and abs(p.x) < front_at(p.y)
        return front or ((p.x - NECK.x) ** 2 + (p.z - NECK.z) ** 2 < .078 ** 2 and p.y > 1.16)
    bmesh.ops.delete(mesh, geom=[face for face in mesh.faces if all(open_at(game(v.co)) for v in face.verts)], context="FACES")
    for vertex in mesh.verts:
        p = game(vertex.co)
        if not vertex.is_boundary or p.y < .76:
            continue
        ring = Vector((p.x - NECK.x, 0, p.z - NECK.z))
        if p.y > 1.16 and ring.length < .095 and not (p.z > 0 and abs(p.x) < front_at(p.y) + .012):
            ring = ring.normalized() * .08
            vertex.co = blender((NECK.x + ring.x, p.y, NECK.z + ring.z))
        elif p.z > 0 and abs(p.x) < front_at(p.y) + .02:
            vertex.co = blender(((1 if p.x > 0 else -1) * front_at(p.y), p.y, p.z))
    mesh.to_mesh(body.data)
    mesh.free()
    parts = [(tube(ring, .0065, blend(color, (0, 0, 0), .16), flat=1.3), body_weights) for ring in loops(body)]
    paint(body, cloth(color))
    apply(body, "SOLIDIFY", thickness=.006, offset=-1)
    return [*parts, (body, body_weights)]


def sweep(path, radii, color, sides=8, across=Vector((1, 0, 0))):
    points, faces = [], []
    for k, at in enumerate(path):
        along = (path[min(k + 1, len(path) - 1)] - path[max(k - 1, 0)]).normalized()
        side = (across - along * across.dot(along)).normalized()
        up = along.cross(side)
        for s in range(sides):
            a = tau * s / sides
            points.append(at + (side * cos(a) + up * sin(a)) * radii[k])
    for k in range(len(path) - 1):
        for s in range(sides):
            a, b = k * sides + s, k * sides + (s + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    faces.append(tuple(range(sides)))
    faces.append(tuple(range((len(path) - 1) * sides, len(path) * sides)))
    return outward(solid("Rod", points, faces, color))


def can():
    # The watering can he carries by its top handle, modelled about the grip.
    grip = JOINT["can"]
    points, faces, colors = [], [], []
    profile = ((.0, -.158), (.05, -.158), (.056, -.15), (.054, -.06), (.05, -.045), (.043, -.045), (.043, -.05), (.0, -.05))
    sides = 18
    for radius, y in profile:
        for s in range(sides):
            a = tau * s / sides
            points.append(grip + Vector((radius * cos(a), y, radius * sin(a))))
            colors.append(steel if radius > .045 else steel_dark)
    for k in range(len(profile) - 1):
        for s in range(sides):
            a, b = k * sides + s, k * sides + (s + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    handle = [grip + Vector((0, -.05 + .05 * sin(a), -.05 * cos(a))) for a in (pi * k / 10 for k in range(11))]
    spout = [grip + Vector((0, -.135 + .11 * t, .045 + .135 * t)) for t in (0, .5, 1)]
    rose = spout[-1]
    parts = [outward(solid("Can", points, faces, colors)), sweep(handle, [.0075] * len(handle), steel_dark), sweep(spout, (.016, .011, .009), steel),
             sweep([rose, rose + Vector((0, .016, .02))], (.009, .021), steel_dark, 10)]
    return [(part, lambda p: {"can": 1}) for part in parts]


def rig():
    data = bpy.data.armatures.new("Hero rig")
    armature = bpy.data.objects.new("Hero rig", data)
    bpy.context.collection.objects.link(armature)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode="EDIT")
    # The game turns each bone about the gardener's own axes from a rest with no turn at all, so every bone is laid
    # along the same axis.
    for name, parent, _ in BONES:
        bone = data.edit_bones.new(name)
        bone.head = blender(JOINT[name])
        bone.tail = bone.head + Vector((0, 0, .04))
        bone.roll = 0
        if parent:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return armature


def join(name, parts, armature):
    for part, weigh in parts:
        if not part.data.color_attributes:
            raise ValueError(f"{part.name} is unpainted")
        groups = {}
        for vertex in part.data.vertices:
            weights = {bone: weight for bone, weight in weigh(game(vertex.co)).items() if weight > .01}
            total = sum(weights.values())
            for bone, weight in weights.items():
                groups.setdefault(bone, part.vertex_groups.get(bone) or part.vertex_groups.new(name=bone)).add([vertex.index], weight / total, "REPLACE")
    bpy.ops.object.select_all(action="DESELECT")
    for part, _ in parts:
        part.select_set(True)
    whole = parts[0][0]
    bpy.context.view_layer.objects.active = whole
    bpy.ops.object.join()
    for face in whole.data.polygons:
        face.use_smooth = True
    whole.data.materials.clear()
    whole.data.materials.append(pigment)
    whole.name = name
    whole.parent = armature
    whole.modifiers.new("Armature", "ARMATURE").object = armature
    return whole


def build(outfits=tuple(OUTFITS)):
    armature = rig()
    face, whiskers = head()
    made = [join("Head", face, armature), join("Beard", whiskers, armature), join("Can", can(), armature)]
    for name in outfits:
        look = OUTFITS[name]
        parts = [*shirt(look), *trousers(look), *watch()]
        for side in (1, -1):
            parts.extend(arm(side, look["sleeve"]))
            parts.extend(sandal(side) if look["shoe"] == "sandal" else shoe(side, look["shoe"] == "boot"))
        if "over" in look:
            parts.extend(overshirt(look))
        made.append(join(name, parts, armature))
    return made, armature


if __name__ == "__main__":
    build()
    bpy.ops.export_scene.gltf(filepath="/tmp/hero.glb", export_format="GLB", export_all_vertex_colors=True,
                              export_animations=False, export_skins=True, export_def_bones=False)
