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
skin, lip, hair_ink, beard_ink, white, iris, ink = map(rgb, ("b47e57", "9c5f4c", "1a1412", "231a16", "efe9e0", "3b2416", "0d0907"))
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
    ("can", "hand-1", (-.022, -.072, .015)),
]
JOINT = {}
for name, parent, offset in BONES:
    JOINT[name] = Vector(offset) + (JOINT[parent] if parent else Vector())

OUTFITS = {
    "Everyday": dict(top="6b7550", pants="2e3a55", hem=.775, sleeve=.21, shoe="sneaker", cuff=.085, buttons=3, trim="e3dccb"),
    "Weekend": dict(top="34497a", pants="c9b48d", hem=.6, sleeve=.36, shoe="sandal", cuff=.12, buttons=4, trim="e8dcc1"),
    "Gardening": dict(top="9b9d9f", pants="5d5a47", hem=.79, sleeve=.17, shoe="boot", cuff=.15, over="8a4334", cargo=True),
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
    return rings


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


def cap(ring, toward, color, depth=.006):
    # A disc closing an open edge, set back inside it so the cloth reads as having an inside.
    middle = centre(ring) - Vector(toward).normalized() * depth
    inner = [p.lerp(middle, .08) - Vector(toward).normalized() * depth * .6 for p in ring]
    count = len(ring)
    faces = [(k, (k + 1) % count, count) for k in range(count)]
    return outward(solid("Cap", [*inner, middle], faces, color), toward)


def tube(ring, radius, color, sides=6, flat=1.0, shift=Vector()):
    # A rolled edge along a ring: a cuff, a collar, a hem.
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


def shell(source, cover, name):
    # A coat over part of `source`: each covered vertex lifted off the surface by `cover` (its thickness there, None
    # where there is none), its edge sunk just under the skin.
    mesh = bmesh.new()
    mesh.from_mesh(source.data)
    thickness = {}
    for vertex in mesh.verts:
        found = cover(game(vertex.co), game(vertex.normal))
        if found is not None:
            thickness[vertex.index] = found
    points, index = [], {}
    faces = []
    for face in mesh.faces:
        if not any(v.index in thickness for v in face.verts):
            continue
        for vertex in face.verts:
            if vertex.index not in index:
                index[vertex.index] = len(points)
                points.append(game(vertex.co) + game(vertex.normal) * thickness.get(vertex.index, -.003))
        faces.append(tuple(index[v.index] for v in face.verts))
    mesh.free()
    part = solid(name, points, faces, (0, 0, 0))
    part.data.color_attributes.remove(part.data.color_attributes[0])
    return part


EYE = Vector((.031, 1.378, 0))
CROWN = Vector((0, 1.405, -.012))


def head_field():
    field = Field("Head", .0028)
    field.ellipsoid(CROWN, (.073, .072, .09))
    field.ellipsoid((0, 1.345, .016), (.06, .066, .064))
    field.ellipsoid((0, 1.295, .049), (.03, .02, .024))
    field.capsule((0, 1.385, .078), (0, 1.356, .09), .0085)
    field.ellipsoid((0, 1.35, .092), (.0115, .0095, .0115))
    field.ellipsoid((0, 1.321, .083), (.02, .0055, .008))
    field.ellipsoid((0, 1.311, .081), (.016, .006, .008))
    for side in (1, -1):
        field.ellipsoid((side * .035, 1.318, .012), (.029, .034, .044))
        field.ellipsoid((side * .04, 1.358, .046), (.018, .015, .018))
        field.ellipsoid((side * .028, 1.398, .069), (.024, .01, .013))
        field.ellipsoid((side * .012, 1.3455, .084), (.007, .0065, .008))
        field.ellipsoid((side * EYE.x, EYE.y, .086), (.017, .0105, .012), negative=True)
        field.ellipsoid((side * .079, 1.368, -.012), (.011, .03, .018), turn=((0, 1, 0), side * .4))
        field.ellipsoid((side * .092, 1.37, -.003), (.007, .018, .01), negative=True)
    field.capsule((0, 1.15, -.016), (0, 1.31, -.006), .041)
    return field.cast()


def face_detail(p):
    return smooth(.0, .05, p.z) * smooth(1.27, 1.3, p.y) * smooth(1.44, 1.41, p.y) + .5 * smooth(.06, .075, abs(p.x)) * smooth(1.33, 1.345, p.y) * smooth(1.41, 1.395, p.y)


def complexion(p, normal):
    across = abs(p.x)
    color = skin
    mouth = smooth(.0045, .0015, abs(p.y - 1.3105)) * smooth(.017, .011, across) * smooth(.07, .078, p.z)
    color = blend(color, lip, .55 * mouth)
    cheek = exp(-((across - .04) / .016) ** 2 - ((p.y - 1.35) / .014) ** 2) * smooth(.03, .05, p.z)
    color = blend(color, rgb("b9765a"), .3 * cheek)
    socket = exp(-((across - EYE.x) / .02) ** 2 - ((p.y - EYE.y) / .012) ** 2) * smooth(.05, .07, p.z)
    color = blend(color, rgb("8f5f41"), .45 * socket)
    under = smooth(1.275, 1.262, p.y) * smooth(-.03, .02, p.z) * smooth(1.2, 1.24, p.y)
    color = blend(color, rgb("7d5238"), .5 * under)
    nostril = exp(-((across - .0075) / .0035) ** 2 - ((p.y - 1.3395) / .003) ** 2) * smooth(.085, .092, p.z)
    return blend(color, rgb("6b4330"), .6 * nostril)


def hair_cover(p, normal):
    u = (p - CROWN).normalized()
    rise = asin(max(-1, min(1, u.y)))
    turn = atan2(abs(u.x), u.z)
    line = table(((0, .47), (.45, .5), (.8, .46), (1.02, .28), (1.12, -.42), (1.3, -.46), (1.42, .22), (1.7, .1), (1.92, -.55), (2.2, -.85), (pi, -.95)), turn)
    inside = smooth(line - .012, line + .035, rise)
    inside *= 1 - smooth(.064, .07, abs(p.x)) * smooth(1.328, 1.336, p.y) * smooth(1.402, 1.394, p.y) * smooth(-.037, -.031, p.z) * smooth(.014, .008, p.z)
    if inside <= 0:
        return None
    top = smooth(.25, .9, rise)
    front = smooth(1.2, .2, turn) * smooth(.25, .75, rise)
    thick = .0065 + .0165 * top + .01 * front * (1 - .3 * smooth(.02, -.04, p.x)) + .004 * smooth(1.9, 2.6, turn) * (1 - top)
    part = exp(-((p.x - .036) / .006) ** 2) * smooth(-.05, .04, p.z) * smooth(.4, .7, rise)
    return inside * (thick + strands(p) * (.3 + .5 * top) - .004 * part) - .003 * (1 - inside)


def strands(p):
    flow = (p.x - .036) * 190 + sin(p.z * 45) * 1.1
    return .002 * sin(flow) + .0009 * sin(flow * 2.7 + 1)


def hair_paint(p, normal):
    return blend(hair_ink, rgb("2e231d"), smooth(-.0015, .0025, strands(p)) * smooth(-.2, .6, normal.y) * .5)


def beard_cover(p, normal):
    # A short boxed beard: up the jaw to the sideburns, round the mouth and across the lip, the cheeks left clear.
    across = abs(p.x)
    if p.y > 1.385:
        return None
    round_face = atan2(across, max(p.z, -.05) + .02)
    cheek_line = table(((0, 1.31), (.45, 1.313), (.85, 1.322), (1.15, 1.338), (1.32, 1.392)), round_face)
    back = smooth(1.46, 1.4, round_face - 1.2 * max(0, 1.335 - p.y))
    under = smooth(1.266, 1.272, p.y + .3 * max(0, .035 - p.z))
    jaw = smooth(cheek_line + .002, cheek_line - .003, p.y) * under * back
    tash = smooth(1.3375, 1.3335, p.y) * smooth(1.318, 1.322, p.y) * smooth(.029, .023, across) * smooth(.07, .078, p.z)
    mouth = smooth(.0195, .016, across) * smooth(1.3, 1.305, p.y) * smooth(1.324, 1.32, p.y) * smooth(.06, .07, p.z)
    cover = max(jaw * (1 - mouth), tash)
    if cover <= .02:
        return None
    return cover * (.0045 + .0016 * smooth(.04, 0, across) * smooth(1.3, 1.28, p.y)) - .0025 * (1 - cover)


def table(points, v):
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        if v <= x1:
            return y0 + (y1 - y0) * smooth(x0, x1, v)
    return points[-1][1]


def eye(found, side):
    # An almond eye sat in its socket: the white, a dark brown iris, the pupil, a catchlight and the lash line over it,
    # each its own layer so they stay crisp however few vertices they have.
    center, normal = surface(found, (side * EYE.x, EYE.y, 1), (0, 0, -1))
    out = normal.lerp(Vector((0, 0, 1)), .65).normalized()
    across = Vector((0, 1, 0)).cross(out).normalized()
    up = out.cross(across).normalized()
    frame = (across, up, out)
    base = center + out * .0012
    points, faces, colors = [], [], []
    for lift, at, radii, dome, swatches in (
        (0, (0, 0), (.0138, .0074), .003, [white, white, rgb("d9cfc2"), rgb("3a2a20")]),
        (.0031, (side * -.0008, .0002), (.0066, .0066), .0012, [iris, iris, rgb("24150d")]),
        (.0044, (side * -.0008, .0002), (.0031, .0031), .0004, [ink, ink]),
        (.005, (-.0026, .0026), (.0013, .0013), .0002, [white, white]),
    ):
        middle = base + out * lift + across * at[0] + up * at[1]
        ring_points, ring_faces, ring_colors = disc(middle, frame, radii, dome, swatches)
        start = len(points)
        points.extend(ring_points)
        faces.extend(tuple(start + i for i in face) for face in ring_faces)
        colors.extend(ring_colors)
    lash = [base + out * (.0034 - .0022 * (t * 2 - 1) ** 2 + .0016) + across * (.0148 * (t * 2 - 1)) + up * (.0062 - .0064 * (t * 2 - 1) ** 2 + w)
            for t in (k / 8 for k in range(9)) for w in (-.0012, .0016)]
    start = len(points)
    points.extend(lash)
    faces.extend((start + 2 * k, start + 2 * k + 2, start + 2 * k + 3, start + 2 * k + 1) for k in range(8))
    colors.extend([rgb("1c1410")] * len(lash))
    return outward(solid("Eye", points, faces, colors), out)


def brow(found, side):
    path = [(side * x, y, 1) for x, y in ((.0115, 1.3975), (.021, 1.4005), (.031, 1.402), (.041, 1.4005), (.049, 1.3965))]
    return stroke(found, path, [(.0034, .0022), (.0038, .0026), (.0036, .0026), (.003, .0022), (.0018, .0014)], hair_ink)


def mouth(found):
    path = [(x, 1.3155 + 10 * x * x, 1) for x in (-.016, -.011, -.005, 0, .005, .011, .016)]
    return stroke(found, path, [(.0008, .0004), (.0012, .0006), (.0013, .0006), (.0013, .0006), (.0013, .0006), (.0012, .0006), (.0008, .0004)],
                  rgb("4a2a20"), lift=.0006)


# The head is sculpted at life size about the chin and set on the shoulders a little larger, as a stylised figure's is.
CHIN = Vector((0, 1.275, -.005))
SET = Vector((0, 1.255, -.005))
LARGER = 1.15


def head():
    dense = head_field()
    scalp = slim(shell(dense, hair_cover, "Hair"), 3000, symmetric=False, relax=1)
    paint(scalp, hair_paint, mix=.3, wash=.01, shadow=.35)
    whiskers = slim(shell(dense, beard_cover, "Beard"), 2000, relax=0)
    paint(whiskers, lambda p, n: beard_ink, mix=0, wash=.012, shadow=.2)
    face = slim(dense, 5200, face_detail)
    paint(face, complexion, mix=.3, wash=.006, shadow=.45)
    found = tree(face)
    features = [mouth(found), *[brow(found, side) for side in (1, -1)]]
    eyes = [eye(found, side) for side in (1, -1)]
    for part in (face, scalp, whiskers, *features, *eyes):
        for vertex in part.data.vertices:
            vertex.co = blender(SET + (game(vertex.co) - CHIN) * LARGER)
    neck = JOINT["neck"].y

    def weigh(p):
        up = smooth(neck, JOINT["head"].y + .01, p.y)
        low = smooth(neck - .06, neck + .01, p.y)
        return {"hips": 1 - low, "neck": low * (1 - up), "head": up}

    rigid = lambda bone: (lambda p: {bone: 1})
    return ([(face, weigh), (scalp, rigid("head")), *[(part, rigid("head")) for part in features], *[(part, rigid("eyes")) for part in eyes]],
            [(whiskers, rigid("head"))])


NECK = Vector((0, 1.25, -.014))


def torso_field(name, grow=0, long=False):
    field = Field(name, .006)
    field.ellipsoid((0, 1.07, -.004), (.14 + grow, .11, .088 + grow))
    field.capsule((-.122, 1.16, -.01), (.122, 1.16, -.01), .044 + grow)
    field.ellipsoid((0, 1.19, -.02), (.08 + grow, .04 + grow, .06 + grow))
    field.ellipsoid((0, .93, -.002), (.112 + grow, .12, .078 + grow))
    field.ellipsoid((0, .82, -.002), (.118 + grow, .07, .088 + grow))
    if long:
        field.ellipsoid((0, .68, -.002), (.182 + grow, .22, .12))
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
    return tube(ring, radius, color, flat=1.25)


def shirt(look):
    parts = []
    top = rgb(look["top"])
    long = look["hem"] < .7
    body = slim(torso_field("Shirt", long=long), 1900)
    cut(body, (0, look["hem"], 0), (0, -1, 0))
    weigh = skirt_weights if long else body_weights
    for ring in loops(body):
        parts.append((tube(ring, .005, blend(top, (0, 0, 0), .1)), weigh))
        parts.append((cap(ring, (0, -1, 0), blend(top, (0, 0, 0), .6), .012), weigh))
    paint(body, cloth(top, lambda p: smooth(.064, .052, ((p.x - NECK.x) ** 2 + (p.z - NECK.z) ** 2) ** .5) * smooth(1.15, 1.19, p.y)))
    parts.append((body, weigh))
    found = tree(body)
    parts.append((collar(found, blend(top, (0, 0, 0), .12), (.07, .066), .0075 if not long else .0095), body_weights))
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
    field.ellipsoid(JOINT[f"arm{side}"], (.047, .047, .047))
    field.limb(along_arm(side, .02), along_arm(side, length + .09), (.047, .046, .046, .046) if length < .3 else (.047, .046, .045, .045, .044, .043, .042, .042))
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
        field.limb(along_arm(side, bare_from - .05), along_arm(side, ELBOW), (.041, .04, .039))
        field.ellipsoid(along_arm(side, ELBOW + .035, 0, .003), (.034, .05, .036), turn=((0, 0, 1), side * .3))
        field.limb(along_arm(side, ELBOW + .03), along_arm(side, WRIST - .005), (.039, .036, .032, .028))
    else:
        field.limb(along_arm(side, bare_from - .04), along_arm(side, WRIST - .005), (.031, .028, .026))
    field.ellipsoid(along_arm(side, WRIST + .038, .004), (.0145, .038, .032), turn=((0, 0, 1), side * .3))
    for forward, reach in ((.0225, .06), (.008, .068), (-.007, .062), (-.021, .047)):
        knuckle = along_arm(side, WRIST + .07, forward + .004)
        middle = along_arm(side, WRIST + .07 + reach * .55, forward * .9 + .01, -.006)
        field.limb(knuckle, middle, (.0094, .009))
        field.limb(middle, along_arm(side, WRIST + .07 + reach * .92, forward * .85 + .012, -.02), (.009, .0084))
    field.limb(along_arm(side, WRIST + .02, .027, -.004), along_arm(side, WRIST + .078, .046, -.012), (.012, .0105, .0095))
    part = slim(field.cast(), 900, symmetric=False, relax=1)
    paint(part, lambda p, n: skin, shadow=.5)
    return [(part, arm_weights(side))]


def watch():
    side = 1
    at = along_arm(side, WRIST - .022)
    axis = arm_axis(side)
    out = Vector((-axis.y, axis.x, 0)) * side
    ring = [at + (out * cos(a) + Vector((0, 0, 1)) * sin(a)) * .0285 for a in (tau * k / 14 for k in range(14))]
    band = tube(ring, .0055, strap, flat=1.9)
    points, faces, colors = disc(at + out * .031, (Vector((0, 0, 1)), axis, out), (.012, .012), .003, [watch_face, watch_face, strap], 12)
    weigh = arm_weights(side)
    return [(band, weigh), (solid("Watch", points, faces, colors), weigh)]


def trousers(look):
    color = rgb(look["pants"])
    field = Field("Trousers", .006)
    field.ellipsoid((0, .82, -.004), (.112, .09, .078))
    for side in (1, -1):
        x = side * .085
        field.limb((x * .92, .73, 0), (x, .42, .004), (.074, .07, .065, .061))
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
    body = slim(torso_field("Overshirt", grow=.011), 1700)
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


def sweep(path, radii, color, sides=8):
    points, faces = [], []
    for k, at in enumerate(path):
        along = (path[min(k + 1, len(path) - 1)] - path[max(k - 1, 0)]).normalized()
        across = Vector((1, 0, 0))
        up = along.cross(across).normalized()
        for s in range(sides):
            a = tau * s / sides
            points.append(at + (across * cos(a) + up * sin(a)) * radii[k])
    for k in range(len(path) - 1):
        for s in range(sides):
            a, b = k * sides + s, k * sides + (s + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    faces.append(tuple(range(sides)))
    faces.append(tuple(range((len(path) - 1) * sides, len(path) * sides)))
    return outward(solid("Can part", points, faces, color))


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
