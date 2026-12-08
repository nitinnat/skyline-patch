import bpy
from math import cos, pi, sin, tau
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
pigment = bpy.data.materials.new("Vertex pigment")
pigment.use_nodes = True
nodes = pigment.node_tree.nodes
color = nodes.new("ShaderNodeVertexColor")
color.layer_name = "Pigment"
surface = nodes.get("Principled BSDF")
surface.inputs["Roughness"].default_value = .81
pigment.node_tree.links.new(color.outputs["Color"], surface.inputs["Base Color"])


def rgb(hex_color):
    return tuple(int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4))


def blend(a, b, t):
    t = min(1, max(0, t))
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def shade(color, p, strength=.06):
    wash = (sin(47 * p.x + 17 * p.z) * sin(39 * p.y - 21 * p.z) +
            .55 * sin(13 * p.x + 11 * p.y + 10 * p.z))
    return tuple(max(0, min(1, c + wash * strength)) for c in color)


def mesh(name, points, faces, paint, subdivision=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(points, [], faces)
    part = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(part)
    bpy.context.view_layer.objects.active = part
    part.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    if subdivision:
        mod = part.modifiers.new("Smooth sculpt", "SUBSURF")
        mod.levels = subdivision
        bpy.ops.object.modifier_apply(modifier=mod.name)
    data.materials.append(pigment)
    layer = data.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain="POINT")
    for vertex, swatch in zip(data.vertices, layer.data):
        swatch.color_srgb = (*paint(vertex.co), 1)
    for face in data.polygons:
        face.use_smooth = True
    part.select_set(False)
    return part


def loft(name, rings, sides, paint, subdivision=0):
    points = [tuple(rings[0][:3])]
    for x, y, z, half_width, depth in rings[1:-1]:
        points.extend((x + half_width * cos(a * tau / sides), y + depth * sin(a * tau / sides), z)
                      for a in range(sides))
    points.append(tuple(rings[-1][:3]))
    faces = []
    last = len(points) - 1
    for s in range(sides):
        nxt = (s + 1) % sides
        faces.extend(((0, 1 + nxt, 1 + s), (last, last - sides + s, last - sides + nxt)))
        for start in range(1, last - sides, sides):
            faces.append((start + s, start + nxt, start + sides + nxt, start + sides + s))
    return mesh(name, points, faces, paint, subdivision)


def quill(name, start, end, width, depth, paint, sides=6, rings=3, fullness=.9):
    start, end = Vector(start), Vector(end)
    axis = end - start
    across = axis.cross(Vector((0, 0, 1))).normalized()
    if across.length == 0:
        across = Vector((1, 0, 0))
    normal = across.cross(axis).normalized()
    points = [start]
    for r in range(1, rings + 1):
        t = r / (rings + 1)
        swelling = sin(pi * t) ** fullness
        points.extend(start + axis * t + swelling * (across * (width * cos(a * tau / sides)) +
                      normal * (depth * sin(a * tau / sides))) for a in range(sides))
    points.append(end)
    faces = []
    last = len(points) - 1
    for s in range(sides):
        nxt = (s + 1) % sides
        faces.extend(((0, 1 + nxt, 1 + s), (last, last - sides + s, last - sides + nxt)))
        for start in range(1, last - sides, sides):
            faces.append((start + s, start + nxt, start + sides + nxt, start + sides + s))
    return mesh(name, points, faces, paint)


def orb(name, center, radii, paint, sides=10, rings=5):
    x, y, z = center
    a, b, c = radii
    profile = [(x, y, z - c, 0, 0)]
    for i in range(1, rings + 1):
        angle = pi * i / (rings + 1)
        profile.append((x, y, z - c * cos(angle), a * sin(angle), b * sin(angle)))
    return loft(name, [*profile, (x, y, z + c, 0, 0)], sides, paint)


def assemble(name, parts, origin=(0, 0, 0)):
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    body = bpy.context.object
    body.name = name
    bpy.context.scene.cursor.location = origin
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    body.select_set(False)
    return body


def feet(width, z, forward, feather, horn, thickness=1, height=.21):
    parts = []
    for x in (-width, width):
        parts.append(quill("Tarsus", (x, forward + .02, z + height), (x, forward, z + .024),
                           .034 * thickness, .03 * thickness, lambda _: feather, 6, 2))
        for toe in (-1, 0, 1):
            tip = (x + .048 * toe, forward - .1 + abs(toe) * .022, z + .01)
            parts.append(quill("Toe", (x, forward + .026, z + .037), tip,
                               .013 * thickness, .014 * thickness, lambda _: horn, 5, 2))
    return parts


def bird_wings(origin, length, base, light, dark, barred=False, motif=None, rounded=False):
    for side, name in ((1, "RightWing"), (-1, "LeftWing")):
        x, y, z = origin
        x *= side
        def pos(span, sweep, lift):
            if rounded:
                sweep -= .15 * sin(pi * span)
            return (x + side * span * length, y + sweep * length, z + lift)
        def brush(p):
            span = abs(p.x - x) / length
            t = .46 + .3 * sin(p.y * 23 + span * 5)
            if barred:
                t -= .52 * max(0, cos(span * 36 + p.y * 11)) ** 3
            color = blend(dark, blend(base, light, t), .65 + .25 * sin(span * pi))
            if motif:
                color = motif(span, (p.y - y) / length, color)
            return shade(color, p, .024)
        parts = [quill("Coverts", pos(-.09, .01, 0), pos(.86, .17, .012),
                       .143 * length, .053, brush, 10, 7 if motif else 5)]
        for i in range(7):
            t = i / 6
            parts.append(quill("Flight feather", pos(.05 + .52 * t, -.03 + .16 * t, -.012),
                               pos(.22 + .78 * t, .37 + .03 * sin(pi * t), -.02),
                               (.055 - .012 * t) * length, .016, brush, 6 if motif else 5, 4 if motif else 2))
        assemble(name, parts, (x, y, z))


def songbird(name, profile, paint, eye, bill, tail, legs, eye_ring=None):
    body = loft("Plumage", profile, 14, paint, 1)
    parts = [body]
    ink, catchlight = rgb("231e21"), rgb("fff3d9")
    y, z = eye
    for side in (-1, 1):
        _, center, normal, _ = body.ray_cast(Vector((side, y, z)), Vector((-side, 0, 0)))
        if eye_ring:
            parts.append(orb("Eye ring", center - normal * .010, (.023, .035, .036), lambda _: eye_ring, 10, 5))
        parts.extend([
            orb("Eye", center - normal * .006, (.024, .027, .028), lambda _: ink, 10, 5),
            orb("Catchlight", center + Vector((side * .014, -.011, .011)),
                (.007, .006, .008), lambda _: catchlight, 6, 2),
        ])
    start, tip, width, depth, color = bill
    parts.append(quill("Bill", (0, *start), (0, *tip), width, depth,
                       lambda p: shade(blend(color, ink, .16 if p.z < start[1] else 0), p, .017),
                       10, 4, .42))
    start, tip, spread, fork, tail_paint = tail
    for i in range(-2, 3):
        parts.append(quill("Tail feather", (i * spread * .5, *start),
                           (i * spread, tip[0] + abs(i) * fork, tip[1]), spread + .009, .013,
                           lambda p: tail_paint(p, abs(i) == 2), 6, 4))
    assemble(name, parts + feet(*legs))


def export():
    bpy.ops.export_scene.gltf(filepath="/tmp/visitor.glb", export_format="GLB",
                              export_all_vertex_colors=True)
