import sys
from math import cos, pi, sin, tau
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

sys.path.insert(0, str(Path(__file__).parents[1] / "cat"))
from cat import blender, capsule, cat_frame as hen_frame, ellipsoid, outward, smooth, solid
from sculpt import blend, pigment, rgb, shade

# A red laying hen in the frame the game poses it in: x to her left side, y up, z forward, standing on y = 0, a metre a
# unit. Her legs hang straight down and her tail stands straight back in the skeleton's rest pose. Blender's frame is
# (x, -z, y).
chestnut, rust, dusk, gold, cream = map(rgb, ("8a3a1a", "a64b20", "5e2410", "c77a2c", "d9a865"))
tail_black, sheen = rgb("1d1a17"), rgb("2f4a3a")
comb_red, comb_deep = rgb("d2312a"), rgb("9e1c1c")
horn, horn_dark = rgb("e2b648"), rgb("b38a2a")
iris, ink, glint = rgb("d98a1f"), rgb("120c08"), rgb("fff6e0")

BONES = [
    ("root", None, (0, 0, 0)),
    ("body", "root", (0, .25, 0)),
    ("neck", "body", (0, .06, .1)),
    ("head", "neck", (0, .11, .06)),
    ("tail", "body", (0, .04, -.14)),
    *[bone for side in (1, -1) for bone in (
        (f"wing{side}", "body", (side * .1, .02, .02)),
        (f"thigh{side}", "body", (side * .05, -.07, .01)),
        (f"shank{side}", f"thigh{side}", (0, -.07, -.02)),
        (f"foot{side}", f"shank{side}", (0, -.09, .01)),
    )],
]
JOINT = {}
for name, parent, offset in BONES:
    JOINT[name] = Vector(offset) + (JOINT[parent] if parent else Vector())

# Where each bone's segment ends for the heat weighting. Only the body, neck, head and thighs carry the feathered body;
# the wings, tail, shanks and feet are rigid parts of their own.
ENDS = {
    "body": Vector((0, .27, -.13)),
    "head": Vector((0, .44, .21)),
    "tail": Vector((0, .36, -.24)),
    **{f"foot{side}": Vector((side * .05, .02, .05)) for side in (1, -1)},
}
HEATED = {"body", "neck", "head", "thigh1", "thigh-1"}


def sculpt_body():
    # One metaball field, so the breast, hackles and fluffed thighs flow into each other as feathers do.
    field = bpy.data.metaballs.new("Hen")
    field.resolution = .006
    field.threshold = .6
    ellipsoid(field, (0, .245, -.01), (.105, .1, .175))
    ellipsoid(field, (0, .235, .075), (.1, .095, .1))
    ellipsoid(field, (0, .28, -.1), (.09, .085, .095))
    ellipsoid(field, (0, .18, -.05), (.09, .07, .12))
    for side in (1, -1):
        ellipsoid(field, (side * .05, .155, 0), (.045, .06, .055))
    capsule(field, (0, .3, .1), (0, .4, .15), .042)
    ellipsoid(field, (0, .335, .105), (.062, .07, .06))
    ellipsoid(field, (0, .43, .165), (.034, .038, .045))
    body = bpy.data.objects.new("Hen field", field)
    bpy.context.collection.objects.link(body)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    data = bpy.data.meshes.new_from_object(body.evaluated_get(depsgraph))
    bpy.data.objects.remove(body)
    part = bpy.data.objects.new("Hen", data)
    bpy.context.collection.objects.link(part)
    bpy.context.view_layer.objects.active = part
    for kind, settings in (("WELD", {"merge_threshold": .001}), ("DECIMATE", {}), ("SMOOTH", {"factor": .5, "iterations": 2})):
        modifier = part.modifiers.new(kind, kind)
        for key, value in settings.items():
            setattr(modifier, key, value)
        if kind == "DECIMATE":
            modifier.ratio = 2600 / len(part.data.polygons)
            modifier.use_collapse_triangulate = True
            modifier.use_symmetry = True
            modifier.symmetry_axis = "X"
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    return part


def plumage(p, normal):
    # Rows of feathers, each a shade darker at its tip, gold hackles over the neck and shoulders, a paler fluff under
    # the belly and thighs.
    x, y, z = p
    scallop = smooth(.55, .95, sin(z * 70 + y * 25 + 3 * sin(abs(x) * 40)) * sin(abs(x) * 45 + y * 60))
    coat = blend(blend(chestnut, rust, smooth(-.05, .12, z) * .6), dusk, scallop * .35)
    hackle = smooth(.3, .36, y + .25 * (z - .1)) * smooth(-.05, .06, z)
    streak = smooth(.3, .9, sin(x * 140 + z * 30))
    coat = blend(coat, blend(gold, rust, streak * .45), hackle)
    fluff = smooth(.2, .14, y) * smooth(.1, -.5, normal.y)
    coat = blend(coat, cream, fluff * .55)
    face = smooth(.4, .42, y) * smooth(.15, .18, z)
    return shade(blend(coat, comb_red, face * .65), p, .02)


def paint(part):
    vertices = part.data.vertices
    layer = part.data.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain="POINT")
    for swatch, vertex in zip(layer.data, vertices):
        swatch.color_srgb = (*plumage(hen_frame(vertex.co), hen_frame(vertex.normal)), 1)


def blob(name, center, radii, color, turn=Quaternion(), sides=12, rings=7):
    # An ellipsoid about `center`, its radii along x, y and z turned by `turn`; `color` paints it from the unit point.
    center = Vector(center)
    unit = [Vector((0, -1, 0))]
    for r in range(1, rings):
        a = pi * r / rings
        unit.extend(Vector((sin(a) * cos(tau * s / sides), -cos(a), sin(a) * sin(tau * s / sides))) for s in range(sides))
    unit.append(Vector((0, 1, 0)))
    points = [center + turn @ Vector((u.x * radii[0], u.y * radii[1], u.z * radii[2])) for u in unit]
    last = len(unit) - 1
    faces = [(0, 1 + (s + 1) % sides, 1 + s) for s in range(sides)]
    for r in range(rings - 2):
        for s in range(sides):
            a, b = 1 + r * sides + s, 1 + r * sides + (s + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    faces.extend((last, last - sides + s, last - sides + (s + 1) % sides) for s in range(sides))
    part = solid(name, points, faces, [color(u) for u in unit])
    outward(part)
    return part


def rod(name, spine, radii, color, sides=7):
    # A tube along `spine`, closed at each end, `color` painting each ring from how far along it is.
    centers = [Vector(p) for p in spine]
    points, colors = [centers[0]], [color(0)]
    for i in range(1, len(centers) - 1):
        ahead = (centers[i + 1] - centers[i - 1]).normalized()
        side = ahead.cross(Vector((0, 0, 1)) if abs(ahead.z) < .9 else Vector((1, 0, 0))).normalized()
        up = side.cross(ahead)
        points.extend(centers[i] + (side * cos(tau * s / sides) + up * sin(tau * s / sides)) * radii[i] for s in range(sides))
        colors.extend([color(i / (len(centers) - 1))] * sides)
    points.append(centers[-1])
    colors.append(color(1))
    last = len(points) - 1
    faces = [(0, 1 + s, 1 + (s + 1) % sides) for s in range(sides)]
    for ring in range(len(centers) - 3):
        for s in range(sides):
            a, b = 1 + ring * sides + s, 1 + ring * sides + (s + 1) % sides
            faces.append((a, a + sides, b + sides, b))
    faces.extend((last, last - sides + (s + 1) % sides, last - sides + s) for s in range(sides))
    part = solid(name, points, faces, colors)
    outward(part)
    return part


def blade(name, outline, thick, color):
    # A flat shape drawn in the y-z plane and given `thick` across x: the comb.
    points = [Vector((side * thick, y, z)) for side in (1, -1) for z, y in outline]
    n = len(outline)
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    faces.extend((i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n))
    part = solid(name, points, faces, [color(p) for p in points])
    outward(part)
    return part


def comb():
    # A single comb of five points standing along the crown, deeper red at its foot.
    outline = [(.205, .452), (.19, .47)]
    for k in range(5):
        z = .18 - k * .017
        outline += [(z + .002, .481 + .006 * sin(pi * k / 4)), (z - .007, .469)]
    outline += [(.1, .455), (.12, .445), (.18, .445)]
    return blade("Comb", outline, .0045, lambda p: blend(comb_deep, comb_red, smooth(.45, .47, p.y)))


def face_parts():
    parts = [comb(), rod("Beak", [(0, .43, .195), (0, .429, .2), (0, .423, .226), (0, .414, .238)], [0, .014, .007, 0],
                         lambda t: blend(horn, horn_dark, t))]
    for side in (1, -1):
        parts.append(blob("Wattle", (side * .009, .392, .19), (.009, .02, .012), lambda u: blend(comb_red, comb_deep, -u.y)))
        parts.append(blob("Lobe", (side * .033, .418, .158), (.006, .01, .009), lambda u: comb_red, sides=8, rings=5))
        out = Vector((side, .15, .55)).normalized()
        turn = Vector((0, 0, 1)).rotation_difference(out)
        center = Vector((side * .028, .44, .185)) - out * .002
        parts.append(blob("Eye", center, (.009, .009, .006), lambda u: ink if u.z > .8 else iris if u.z > .3 else dusk, turn, 10, 6))
        parts.append(blob("Glint", center + out * .006 + Vector((0, .003, .002)), (.002, .002, .001), lambda u: glint, turn, 6, 3))
    return parts


def wing(side):
    # A folded wing along her side: coverts in the coat's red over darker flight feathers lying back to the tail.
    turn = Quaternion((1, 0, 0), .2) @ Quaternion((0, 1, 0), side * .08)

    def feathers(u):
        back = smooth(-.1, -.8, u.z)
        rows = smooth(.3, .8, sin(u.z * 14 + u.y * 4))
        return shade(blend(blend(rust, chestnut, rows * .5), blend(dusk, tail_black, .4), back * .85), u * .05, .02)

    return blob("Wing", (side * .095, .255, -.02), (.03, .075, .13), feathers, turn, 14, 8)


def tail():
    # A closed fan of black tail feathers with a green sheen, standing up and back from the rump.
    parts = []
    for k in range(7):
        x = (k - 3) * .011
        base = Vector((x, .29, -.12))
        tip = Vector((x * 2.6, .46 - abs(x) * 1.2, -.26 + abs(x) * .6))
        mid = base.lerp(tip, .55) + Vector((0, .02, -.02))
        parts.append(rod("Tail", [base, base.lerp(mid, .4), mid, mid.lerp(tip, .6), tip],
                         [0, .026, .034, .024, 0], lambda t: blend(tail_black, sheen, smooth(.3, .9, t) * .7), 6))
    for side in (1, -1):
        root = Vector((side * .02, .3, -.11))
        tip = Vector((side * .05, .36, -.21))
        parts.append(rod("Covert", [root, root.lerp(tip, .5), tip], [0, .03, 0], lambda t: blend(dusk, tail_black, t)))
    return parts


def legs(side):
    hock, foot = JOINT[f"shank{side}"], JOINT[f"foot{side}"]
    scales = lambda t: blend(horn, horn_dark, .4 * smooth(.4, .6, sin(t * 40)))
    shank = rod("Shank", [hock + Vector((0, .02, 0)), hock, hock.lerp(foot, .5), foot, foot - Vector((0, .012, 0))],
                [0, .012, .0105, .0095, 0], scales)
    toes = []
    ground = Vector((foot.x, .007, foot.z))
    for spread, length in ((-.45, .055), (0, .062), (.45, .055), (pi, .028)):
        reach = Vector((sin(spread) * side, 0, cos(spread)))
        knuckle = ground + reach * length * .5 + Vector((0, .004, 0))
        toes.append(rod("Toe", [ground + Vector((0, .006, 0)), knuckle, ground + reach * length],
                        [0, .0065, 0], lambda t: blend(horn, horn_dark, t * .5), 6))
    return [(shank, f"shank{side}")] + [(toe, f"foot{side}") for toe in toes]


def rig():
    data = bpy.data.armatures.new("Hen rig")
    armature = bpy.data.objects.new("Hen rig", data)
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
        bone.use_deform = name in HEATED
        if parent:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return armature


def rest_square(armature):
    # The game turns each bone about the hen's own axes from a rest with no turn at all.
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode="EDIT")
    for bone in armature.data.edit_bones:
        bone.use_connect = False
        bone.tail = bone.head + Vector((0, 0, .04))
        bone.roll = 0
        bone.use_deform = True
    bpy.ops.object.mode_set(mode="OBJECT")


def bind(armature, body, rigid):
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    for part, bone in rigid:
        part.vertex_groups.new(name=bone).add(range(len(part.data.vertices)), 1, "REPLACE")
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
    rigid = [(part, "head") for part in face_parts()]
    rigid += [(part, "tail") for part in tail()]
    for side in (1, -1):
        rigid += [(wing(side), f"wing{side}"), *legs(side)]
    armature = rig()
    hen = bind(armature, body, rigid)
    rest_square(armature)
    hen.name = "Hen"


if __name__ == "__main__":
    build()
    bpy.ops.export_scene.gltf(filepath="/tmp/hen.glb", export_format="GLB", export_all_vertex_colors=True,
                              export_animations=False, export_skins=True, export_def_bones=False)
