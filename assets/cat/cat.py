import sys
from math import cos, exp, sin, tau
from pathlib import Path

import bmesh
import bpy
from mathutils import Quaternion, Vector

sys.path.insert(0, str(Path(__file__).parents[1] / "visitors"))
from sculpt import blend, pigment, rgb, shade

# The farm cat in the frame the game poses it in: x to its left side, y up, z forward, standing on y = 0 with its legs
# straight down and its tail straight back, as the skeleton's rest pose has them. Blender's frame is (x, -z, y).
ginger, stripe, cream, pink, amber, ink, nose_pink = map(rgb, (
    "d8893c", "a65a24", "f4ead8", "d99a92", "c9a43a", "15110c", "c98078",
))
deep = rgb("8e4a1d")

BONES = [
    ("root", None, (0, 0, 0)),
    ("hips", "root", (0, .56, -.36)),
    ("spine", "hips", (0, .01, .36)),
    ("chest", "spine", (0, -.01, .34)),
    ("neck", "chest", (0, .06, .14)),
    ("head", "neck", (0, .18, .14)),
    ("eyes", "head", (0, .025, .13)),
    ("tail0", "hips", (0, .06, -.2)),
    *[(f"tail{k}", f"tail{k - 1}", (0, 0, -.14)) for k in range(1, 7)],
    *[bone for side in (1, -1) for bone in (
        (f"thigh{side}", "hips", (side * .11, -.06, -.02)),
        (f"shin{side}", f"thigh{side}", (0, -.21, 0)),
        (f"hock{side}", f"shin{side}", (0, -.2, 0)),
        (f"hindPaw{side}", f"hock{side}", (0, -.17, 0)),
    )],
    *[bone for side in (1, -1) for bone in (
        (f"arm{side}", "chest", (side * .1, -.1, .02)),
        (f"forearm{side}", f"arm{side}", (0, -.25, 0)),
        (f"forePaw{side}", f"forearm{side}", (0, -.24, 0)),
    )],
]
JOINT = {}
for name, parent, offset in BONES:
    JOINT[name] = Vector(offset) + (JOINT[parent] if parent else Vector())

# Where each bone's segment ends for the heat weighting: its child's joint, or a point along the part it carries.
ENDS = {
    "head": Vector((0, .79, .78)),
    "tail6": Vector((0, .62, -1.52)),
    **{f"hindPaw{side}": Vector((side * .11, -.1, -.3)) for side in (1, -1)},
    **{f"forePaw{side}": Vector((side * .1, -.05, .42)) for side in (1, -1)},
}
NO_HEAT = {"root", "eyes"}


def blender(p):
    x, y, z = p
    return Vector((x, -z, y))


def cat_frame(v):
    return Vector((v.x, v.z, -v.y))


def smooth(low, high, x):
    t = min(1, max(0, (x - low) / (high - low)))
    return t * t * (3 - 2 * t)


# The body as one metaball field, so the neck, shoulders, haunches and tail flow into each other as fur does.
SURFACE = .575


def ellipsoid(field, center, radii, stiffness=2, negative=False):
    element = field.elements.new(type="ELLIPSOID")
    element.co = blender(center)
    element.radius = 1 / SURFACE
    element.size_x, element.size_y, element.size_z = radii[0], radii[2], radii[1]
    element.stiffness = stiffness
    element.use_negative = negative


def capsule(field, start, end, radius, stiffness=2):
    a, b = blender(start), blender(end)
    element = field.elements.new(type="CAPSULE")
    element.co = (a + b) / 2
    element.radius = radius / SURFACE
    element.size_x = (b - a).length / 2
    element.rotation = Vector((1, 0, 0)).rotation_difference((b - a).normalized())
    element.stiffness = stiffness


def sculpt_body():
    field = bpy.data.metaballs.new("Cat")
    field.resolution = .007
    field.threshold = .6
    ellipsoid(field, (0, .56, .22), (.13, .205, .19))
    ellipsoid(field, (0, .41, .3), (.15, .09, .15))
    ellipsoid(field, (0, .55, -.05), (.12, .16, .22))
    ellipsoid(field, (0, .45, -.17), (.095, .075, .15))
    ellipsoid(field, (0, .6, -.36), (.13, .15, .15))
    ellipsoid(field, (0, .66, .46), (.09, .11, .1))
    for side in (1, -1):
        ellipsoid(field, (side * .09, .45, -.36), (.065, .15, .115))
        ellipsoid(field, (side * .08, .42, .35), (.062, .17, .08))
        capsule(field, (side * .11, .4, -.39), (side * .11, .28, -.41), .062)
        capsule(field, (side * .11, .28, -.41), (side * .11, .1, -.41), .045)
        capsule(field, (side * .11, .1, -.41), (side * .11, -.06, -.38), .036)
        ellipsoid(field, (side * .11, -.078, -.35), (.045, .03, .062))
        capsule(field, (side * .095, .42, .36), (side * .1, .23, .35), .065)
        ellipsoid(field, (side * .1, .215, .345), (.048, .05, .055))
        capsule(field, (side * .1, .21, .36), (side * .1, -.02, .37), .043)
        ellipsoid(field, (side * .1, -.04, .39), (.045, .029, .056))
        ellipsoid(field, (side * .023, .768, .712), (.03, .024, .028))
        ellipsoid(field, (side * .052, .83, .725), (.03, .022, .024), negative=True)
    capsule(field, (0, .6, .42), (0, .74, .57), .088)
    ellipsoid(field, (0, .835, .62), (.112, .092, .1))
    ellipsoid(field, (0, .78, .645), (.125, .065, .08))
    ellipsoid(field, (0, .8, .69), (.04, .035, .055))
    ellipsoid(field, (0, .742, .7), (.026, .02, .03))
    tail = [(0, .6, -.48), (0, .62, -.58), (0, .62, -.8), (0, .62, -1.05), (0, .62, -1.3), (0, .62, -1.5)]
    for k, (a, b) in enumerate(zip(tail, tail[1:])):
        capsule(field, a, b, .042 - .004 * k)
    body = bpy.data.objects.new("Cat field", field)
    bpy.context.collection.objects.link(body)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    data = bpy.data.meshes.new_from_object(body.evaluated_get(depsgraph))
    bpy.data.objects.remove(body)
    part = bpy.data.objects.new("Cat", data)
    bpy.context.collection.objects.link(part)
    simplify(part, 3250)
    return part


def simplify(part, faces):
    bpy.context.view_layer.objects.active = part
    weld = part.modifiers.new("Weld", "WELD")
    weld.merge_threshold = .001
    bpy.ops.object.modifier_apply(modifier=weld.name)
    detail = part.vertex_groups.new(name="Detail")
    for vertex in part.data.vertices:
        p = cat_frame(vertex.co)
        detail.add([vertex.index], .08 * smooth(.5, .62, p.z) * smooth(.66, .74, p.y), "REPLACE")
    decimate = part.modifiers.new("Decimate", "DECIMATE")
    decimate.ratio = faces / len(part.data.polygons)
    decimate.use_collapse_triangulate = True
    decimate.use_symmetry = True
    decimate.symmetry_axis = "X"
    decimate.vertex_group = detail.name
    decimate.vertex_group_factor = .12
    decimate.invert_vertex_group = True
    bpy.ops.object.modifier_apply(modifier=decimate.name)
    part.vertex_groups.clear()
    smooth_out = part.modifiers.new("Relax", "SMOOTH")
    smooth_out.factor = .5
    smooth_out.iterations = 2
    bpy.ops.object.modifier_apply(modifier=smooth_out.name)


def coat(p, normal):
    x, y, z = p
    across = abs(x)
    if z < -.52:
        ring = sin((z + .52) * 27 + .5 * sin(x * 30 + y * 20))
        tip = smooth(-1.3, -1.5, z)
        return blend(blend(ginger, stripe, smooth(0, .6, ring) * .95), deep, tip * .8)
    if y < .36:
        bar = sin(y * 30 + (z > 0) * 1.5)
        sock = smooth(.07, .03, y) if z < 0 else smooth(.08, .04, y)
        legs = blend(ginger, stripe, smooth(.2, .8, bar) * .65 * smooth(.04, .16, y))
        return blend(legs, cream, sock)
    if z > .52 and y > .68:
        return face(p)
    phase = z * 19 + 30 * (.72 - y) ** 2 + .5 * sin(y * 11 + across * 7)
    band = smooth(.15, .7, sin(phase)) * smooth(.42, .56, y)
    spine_line = exp(-(across / .04) ** 2) * smooth(.62, .72, y)
    fur = blend(blend(ginger, stripe, band), deep, max(spine_line * .7, band * .3))
    belly = smooth(.5, .42, y) * smooth(.1, -.45, normal.y)
    bib = smooth(.4, .5, z) * smooth(.68, .56, y) * smooth(.11, .05, across)
    throat = smooth(.46, .56, z) * smooth(.74, .66, y) * smooth(.09, .04, across)
    return blend(fur, cream, max(belly, bib, throat))


def face(p):
    x, y, z = p
    across = abs(x)
    forehead = smooth(.855, .885, y) * smooth(.62, .67, z) * smooth(.045, .03, across)
    lines = smooth(.4, .1, abs(sin(across * 90)))
    cheek = smooth(.07, .1, across) * smooth(.012, .004, abs(y - (.808 - .9 * (.69 - z)))) * smooth(.58, .64, z)
    crown = smooth(.88, .91, y) * smooth(.012, .0, abs(sin((z - .6) * 40)) - .5)
    fur = blend(ginger, stripe, max(forehead * lines * .8, cheek, crown) * .95)
    eye_ring = smooth(.034, .024, (Vector((across, y, z)) - Vector((.05, .826, .71))).length)
    muzzle = smooth(.79, .772, y) * smooth(.69, .72, z) + smooth(.775, .76, y) * smooth(.66, .7, z)
    chin = smooth(.765, .745, y) * smooth(.6, .65, z)
    color = blend(blend(fur, cream, eye_ring * .35), cream, max(muzzle, chin))
    lips = smooth(.004, .0, abs(y - .772 + 2 * across * across)) * smooth(.045, .02, across) * smooth(.72, .74, z)
    return blend(color, deep, lips * .6)


def paint(part):
    # Each vertex's coat is blended with its neighbours', so a stripe never lands as a lone dark speck.
    vertices = part.data.vertices
    colors = [shade(coat(cat_frame(v.co), cat_frame(v.normal)), cat_frame(v.co), .015) for v in vertices]
    near = [[] for _ in vertices]
    for edge in part.data.edges:
        a, b = edge.vertices
        near[a].append(b)
        near[b].append(a)
    colors = [blend(colors[i], tuple(sum(colors[j][c] for j in near[i]) / len(near[i]) for c in range(3)), .6) for i in range(len(vertices))]
    layer = part.data.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain="POINT")
    for swatch, color in zip(layer.data, colors):
        swatch.color_srgb = (*color, 1)


def solid(name, points, faces, colors):
    data = bpy.data.meshes.new(name)
    data.from_pydata([blender(p) for p in points], [], faces)
    data.validate()
    part = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(part)
    layer = data.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain="POINT")
    for swatch, color in zip(layer.data, colors):
        swatch.color_srgb = (*color, 1)
    return part


def surface(body, at, toward):
    hit, where, normal, _ = body.ray_cast(blender(at), blender(toward).normalized())
    if not hit:
        raise ValueError(f"nothing on the cat's face at {at}")
    return cat_frame(where), cat_frame(normal)


def ear(side):
    # A rounded triangular cup: the coat colour behind, a pink hollow in front with cream tufts at its inner edge.
    base, tip = Vector((side * .058, .885, .6)), Vector((side * .088, .975, .585))
    out = Vector((side, 0, 0)).lerp(Vector((0, 0, 1)), .72).normalized()
    up = (tip - base).normalized()
    across = up.cross(out).normalized() * side
    rows, cols = 6, 8
    points, colors = [], []
    for front in (False, True):
        for r in range(rows + 1):
            t = r / rows
            width = .044 * max(0, 1 - t ** 1.6) ** .55
            thick = .004 + .012 * (1 - t)
            for c in range(cols + 1):
                s = c / cols * 2 - 1
                hollow = (1 - s * s) * .016 * (1 - t ** 2)
                points.append(base.lerp(tip, t) + across * (s * width) + out * ((thick if front else 0) - hollow))
                if not front:
                    colors.append(blend(ginger, deep, .45 * t * t))
                else:
                    inner = s * side < 0
                    tuft = smooth(.55, .9, abs(s)) * smooth(.75, .25, t) * inner
                    rim = smooth(.7, .95, abs(s))
                    colors.append(blend(blend(pink, ginger, rim), cream, tuft))
    stride = cols + 1
    half = (rows + 1) * stride
    faces = []
    for r in range(rows):
        for c in range(cols):
            a = r * stride + c
            faces.append((a, a + stride, a + stride + 1, a + 1))
            faces.append((half + a, half + a + 1, half + a + stride + 1, half + a + stride))
        for c, flip in ((0, False), (cols, True)):
            a, b = r * stride + c, (r + 1) * stride + c
            rim = (a, half + a, half + b, b)
            faces.append(rim[::-1] if flip else rim)
    part = solid("Ear", points, faces, colors)
    outward(part)
    return part


def outward(part):
    mesh = bmesh.new()
    mesh.from_mesh(part.data)
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    mesh.to_mesh(part.data)
    mesh.free()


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


def eye(body, side):
    # An almond eye sat in its socket and turned a little out from the nose: an amber iris ringed darker, a dark lid
    # line round it, a tall pupil and a catchlight, each its own layer so they stay crisp however few vertices they have.
    center, normal = surface(body, (side * .052, .83, 1), (0, 0, -1))
    out = normal.lerp(Vector((0, 0, 1)), .5).normalized()
    tilt = Quaternion(out, side * .18)
    across = tilt @ Vector((0, 1, 0)).cross(out).normalized()
    up = out.cross(across).normalized()
    if side < 0:
        across = -across
    frame = (across, up, out)
    base = center - out * .004
    points, faces, colors = [], [], []
    for layer, (lift, radii, dome, swatches) in enumerate((
        (0, (.029, .021), .009, [amber, amber, rgb("a57f22"), ink, ink]),
        (.0095, (.0085, .017), .001, [ink, ink]),
        (.0105, (.004, .004), .0005, [rgb("fff6e0"), rgb("fff6e0")]),
    )):
        at = base + out * lift + (across * -.009 + up * .008 if layer == 2 else Vector())
        ring_points, ring_faces, ring_colors = disc(at, frame, radii, dome, swatches)
        start = len(points)
        points.extend(ring_points)
        faces.extend(tuple(start + i for i in face) for face in ring_faces)
        colors.extend(ring_colors)
    return solid("Eye", points, faces if side > 0 else [face[::-1] for face in faces], colors)


def nose(body):
    # The leather: a soft inverted triangle on the end of the muzzle.
    center, normal = surface(body, (0, .792, 1), (0, 0, -1))
    up = Vector((0, 1, 0))
    across = Vector((1, 0, 0))
    lift = normal * .004
    rim = [center + lift + across * (.017 * cos(a)) + up * (.009 * sin(a)) * (1 if sin(a) > 0 else 1.6)
           - up * .004 * (1 - abs(cos(a))) * (sin(a) < 0) for a in (tau * k / 10 for k in range(10))]
    rim = [p - normal * (.01 * (abs(p.x) / .017) ** 2) for p in rim]
    points = [center + normal * .006, *rim, center - normal * .012]
    faces = [(0, 1 + k, 1 + (k + 1) % 10) for k in range(10)] + [(11, 1 + (k + 1) % 10, 1 + k) for k in range(10)]
    part = solid("Nose", points, faces, [nose_pink] * len(points))
    outward(part)
    return part


def rig():
    data = bpy.data.armatures.new("Cat rig")
    armature = bpy.data.objects.new("Cat rig", data)
    bpy.context.collection.objects.link(armature)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode="EDIT")
    children = {}
    for name, parent, _ in BONES:
        children.setdefault(parent, []).append(name)
    for name, parent, _ in BONES:
        bone = data.edit_bones.new(name)
        bone.head = blender(JOINT[name])
        reach = ENDS.get(name) or (JOINT[children[name][0]] if name in children else JOINT[name] + Vector((0, 0, .05)))
        bone.tail = blender(reach)
        bone.use_deform = name not in NO_HEAT
        if parent:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return armature


def rest_square(armature):
    # The game turns each bone about the cat's own axes from a rest with no turn at all, so every bone is laid along the
    # same axis once the weights are in.
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode="EDIT")
    for bone in armature.data.edit_bones:
        bone.use_connect = False
        bone.tail = bone.head + Vector((0, 0, .04))
        bone.roll = 0
        bone.use_deform = True
    bpy.ops.object.mode_set(mode="OBJECT")


def weigh_rigid(part, bone):
    group = part.vertex_groups.new(name=bone)
    group.add(range(len(part.data.vertices)), 1, "REPLACE")


def bind(armature, body, rigid):
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    head = body.vertex_groups.get("head") or body.vertex_groups.new(name="head")
    for vertex in body.data.vertices:
        p = cat_frame(vertex.co)
        held = smooth(.6, .68, p.z + .5 * (p.y - .8)) * smooth(.7, .76, p.y)
        if held <= 0:
            continue
        for group in list(vertex.groups):
            name = body.vertex_groups[group.group].name
            if name != "head":
                body.vertex_groups[group.group].add([vertex.index], group.weight * (1 - held), "REPLACE")
        current = next((g.weight for g in vertex.groups if g.group == head.index), 0)
        head.add([vertex.index], current + held * (1 - current), "REPLACE")
    for part, bone in rigid:
        weigh_rigid(part, bone)
    bpy.ops.object.select_all(action="DESELECT")
    for part in [body, *(part for part, _ in rigid)]:
        part.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    bpy.ops.object.vertex_group_limit_total(limit=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    for face in body.data.polygons:
        face.use_smooth = True
    body.data.materials.clear()
    body.data.materials.append(pigment)
    return body


def build():
    body = sculpt_body()
    paint(body)
    rigid = [(nose(body), "head"), *[(part, bone) for side in (1, -1) for part, bone in ((eye(body, side), "eyes"), (ear(side), "head"))]]
    armature = rig()
    cat = bind(armature, body, rigid)
    rest_square(armature)
    cat.name = "Cat"
    return cat, armature


if __name__ == "__main__":
    build()
    bpy.ops.export_scene.gltf(filepath="/tmp/cat.glb", export_format="GLB", export_all_vertex_colors=True,
                              export_animations=False, export_skins=True, export_def_bones=False)
