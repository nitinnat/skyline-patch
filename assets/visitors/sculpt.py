import bpy
from math import cos, pi, sin, tau
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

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


def mesh(name, points, faces, paint, subdivision=0, material=pigment):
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
    data.materials.append(material)
    layer = data.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain="POINT")
    for vertex, swatch in zip(data.vertices, layer.data):
        swatch.color_srgb = (*paint(vertex.co), 1)
    for face in data.polygons:
        face.use_smooth = True
    part.select_set(False)
    return part


# Faces for a tube of rings closed by a point at each end.
def capped(count, sides):
    faces = []
    last = count - 1
    for s in range(sides):
        nxt = (s + 1) % sides
        faces.extend(((0, 1 + nxt, 1 + s), (last, last - sides + s, last - sides + nxt)))
        for start in range(1, last - sides, sides):
            faces.append((start + s, start + nxt, start + sides + nxt, start + sides + s))
    return faces


def loft(name, rings, sides, paint, subdivision=0):
    points = [tuple(rings[0][:3])]
    for x, y, z, half_width, depth in rings[1:-1]:
        points.extend((x + half_width * cos(a * tau / sides), y + depth * sin(a * tau / sides), z)
                      for a in range(sides))
    points.append(tuple(rings[-1][:3]))
    return mesh(name, points, capped(len(points), sides), paint, subdivision)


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
    return mesh(name, points, capped(len(points), sides), paint)


def orb(name, center, radii, paint, sides=10, rings=5):
    x, y, z = center
    a, b, c = radii
    profile = [(x, y, z - c, 0, 0)]
    for i in range(1, rings + 1):
        angle = pi * i / (rings + 1)
        profile.append((x, y, z - c * cos(angle), a * sin(angle), b * sin(angle)))
    return loft(name, [*profile, (x, y, z + c, 0, 0)], sides, paint)


# Rings swept along a bending spine of (x, y, z, half width, half height), each end closed to a point: the bodies, heads
# and tails of animals that stand on the ground. A ring's width lies across the body and its height in the plane of the
# spine and the body's side.
def tube(name, spine, sides, paint, subdivision=0):
    centers = [Vector(ring[:3]) for ring in spine]
    points = [tuple(centers[0])]
    for i in range(1, len(spine) - 1):
        tangent = (centers[i + 1] - centers[i - 1]).normalized()
        up = Vector((1, 0, 0)).cross(tangent).normalized()
        across = tangent.cross(up)
        _, _, _, half_width, half_height = spine[i]
        points.extend(tuple(centers[i] + across * (half_width * cos(a * tau / sides)) +
                            up * (half_height * sin(a * tau / sides))) for a in range(sides))
    points.append(tuple(centers[-1]))
    return mesh(name, points, capped(len(points), sides), paint, subdivision)


# Two eyes set into the sides of a head where a ray from the side meets it, each with a catchlight; `iris` paints the
# eye from the point on it and the side it is on.
def eyes(head, y, z, radii, iris, inset=.4):
    catchlight = rgb("fff6e6")
    parts = []
    for side in (-1, 1):
        _, center, normal, _ = head.ray_cast(Vector((side, y, z)), Vector((-side, 0, 0)))
        center = center - normal * radii[0] * inset
        parts.extend([
            orb("Eye", center, radii, lambda p, side=side: iris(p, side), 12, 6),
            orb("Catchlight", center + Vector((side * radii[0] * .8, -radii[1] * .35, radii[2] * .4)),
                tuple(r * .26 for r in radii), lambda _: catchlight, 6, 2),
        ])
    return parts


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


# A fledgling: a bird a few days out of the nest, fluffed up, short in the wing and stub-tailed, with the yellow gape at
# the corners of its bill and a softer, speckled breast. Its script sets this before it sculpts its parents' bird.
young = False


def fledgling(paint):
    def soft(p):
        speckle = max(0, sin(97 * p.x + 13 * p.z) * sin(89 * p.y + 11 * p.x) * sin(83 * p.z)) ** .5
        breast = min(1, max(0, (-.02 - p.y) * 9)) * min(1, max(0, (.17 - p.z) * 9))
        return blend(blend(paint(p), (.84, .79, .7), .22), (.25, .2, .16), speckle * breast * .55)
    return soft


# The folded legs of a frog or toad sitting up: arms propping the chest, haunches tucked along the flanks and the long
# feet on the ground beside them, with splayed toes. `reach` stretches the hind legs.
def anuran_legs(width, skin, toes, reach=1):
    parts = []
    for side in (-1, 1):
        for i in range(4):
            spread = (i - 1.5) * .32
            parts.append(quill("Finger", (side * (width * .6 + .02), -.31, .02),
                               (side * (width * .6 + .07 * sin(spread + .3)), -.31 - .08 * cos(spread), .006),
                               .012, .008, toes, 5, 2))
        for i in range(5):
            spread = (i - 2) * .26
            parts.append(quill("Toe", (side * (width + .05), -.02 * reach, .016),
                               (side * (width + .05 + .11 * reach * sin(spread + .2)), -.02 * reach - .14 * reach * cos(spread), .006),
                               .013, .008, toes, 5, 2))
        parts += [
            quill("Arm", (side * width * .62, -.17, .17), (side * width * .6, -.3, .015), .036, .032, skin, 8, 3),
            orb("Thigh", (side * width, .1, .1), (.075, .17 * reach, .07), skin, 12, 5),
            quill("Shank", (side * (width + .04), .24 * reach, .06), (side * (width + .05), -.04 * reach, .04),
                  .045, .038, skin, 8, 3),
            orb("Foot", (side * (width + .05), .02 * reach, .02), (.05, .11 * reach, .02), skin, 8, 3),
        ]
    return parts


def bird_wings(origin, length, base, light, dark, barred=False, motif=None, rounded=False):
    if young:
        length *= .8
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


def insect_wings(hinge, outlines, glass, vein):
    membrane = pigment.copy()
    membrane.name = "Wing membrane"
    membrane.surface_render_method = "BLENDED"
    nodes = membrane.node_tree.nodes
    surface = nodes.get("Principled BSDF")
    surface.inputs["Alpha"].default_value = .57
    surface.inputs["Roughness"].default_value = .4

    for side, name in ((1, "RightWing"), (-1, "LeftWing")):
        parts = []
        for outline in outlines:
            points, faces, colors = [], [], []
            chords = (0, .065, .235, .30, .61, .93, 1)
            for i, (x, front, back, z) in enumerate(outline):
                spread = i / (len(outline) - 1)
                for j, chord in enumerate(chords):
                    y = front + chord * (back - front)
                    points.append((side * x, y, z + .02 * sin(pi * chord) * sin(pi * spread)))
                    tint = vein if j in (0, 2, 6) else glass
                    colors.append(tint)
            width = len(chords)
            for row in range(len(outline) - 1):
                for col in range(width - 1):
                    i = row * width + col
                    face = (i, i + 1, i + width + 1, i + width)
                    faces.append(face if side == 1 else face[::-1])
            swatches = iter(colors)
            parts.append(mesh("Wing", points, faces, lambda _: next(swatches), material=membrane))
        assemble(name, parts, (side * hinge[0], hinge[1], hinge[2]))


def songbird(name, profile, paint, eye, bill, tail, legs, eye_ring=None):
    if young:
        profile = [(x, y, z, width * 1.08, depth * 1.08) for x, y, z, width, depth in profile]
        paint = fledgling(paint)
        start, tip, *rest = tail
        tail = (start, tuple(a + (b - a) * .35 for a, b in zip(start, tip)), *rest)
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
    if young:
        gape = rgb("f2cf5a")
        parts.extend(orb("Gape", (side * width * 1.1, start[0] - .006, start[1] - depth * .4), (.028, .03, .022), lambda _: gape, 8, 4)
                     for side in (-1, 1))
    start, tip, spread, fork, tail_paint = tail
    for i in range(-2, 3):
        parts.append(quill("Tail feather", (i * spread * .5, *start),
                           (i * spread, tip[0] + abs(i) * fork, tip[1]), spread + .009, .013,
                           lambda p: tail_paint(p, abs(i) == 2), 6, 4))
    assemble(name, parts + feet(*legs))


def export():
    bpy.ops.export_scene.gltf(filepath="/tmp/visitor.glb", export_format="GLB",
                              export_all_vertex_colors=True)


def ramp(value, edge, width=.025):
    return min(1, max(0, (value - edge) / width + .5))


def oval(x, y, center, radii, feather=.24):
    return 1 - ramp(((x - center[0]) / radii[0]) ** 2 + ((y - center[1]) / radii[1]) ** 2, 1, feather)


def spot(center, radii, paint, sides=10):
    x, y = center
    a, b = radii
    return [(x + a * cos(i * tau / sides), y + b * sin(i * tau / sides)) for i in range(sides)], paint


def lepidopteran(name, fore, hind, fore_paint, hind_paint, coat, *, bulk=1, roof=0, comb=0,
                 fore_marks=(), hind_marks=(), abdomen=None):
    fur, shadow, ink = map(rgb, coat)

    def body_paint(p):
        return shade(blend(shadow, fur, .56 + 2.4 * p.z + .12 * cos(134 * p.y)), p, .045)

    parts = [
        quill("Abdomen", (0, -.12, .009), (0, .48, -.018), .056 * bulk, .044 * bulk, abdomen or body_paint, 10, 5),
        orb("Thorax", (0, -.073, .025), (.082 * bulk, .148, .073 * bulk), body_paint, 12, 6),
        orb("Head", (0, -.204, .031), (.054 * bulk, .056, .055), body_paint, 10, 4),
    ]
    for side in (-1, 1):
        parts.append(orb("Eye", (side * .047 * bulk, -.224, .047), (.019, .027, .026), lambda _: ink, 7, 3))
        tip_x, tip_y = (.155, -.425) if roof else (.133, -.492)
        feeler = [Vector((side * x, y, z)) for x, y, z in (
            (.033, -.237, .065), (.071, -.314, .111), (tip_x - .037, tip_y + .045, .133),
            (tip_x, tip_y, .138),
        )]
        for a, b in zip(feeler, feeler[1:]):
            reach = (b - a) * .12
            parts.append(quill("Antenna", a - reach, b + reach, .008, .008, lambda _: ink, 5, 2))
        if not roof:
            parts.append(orb("Antenna club", feeler[-1], (.013, .024, .013), lambda _: ink, 7, 3))
        for i in range(1, comb + 1):
            t = i / (comb + 1)
            start = feeler[1].lerp(feeler[2], t)
            length = .045 * sin(pi * t)
            for direction in (-1, 1):
                end = start + Vector((side * (direction * length + .014), -.016 + direction * length / 2, -.009))
                parts.append(quill("Antenna tooth", start, end, .004, .004, lambda _: shadow, 4, 1))
        for i in range(3):
            parts.append(quill("Leg", (side * .027, -.128 + i * .064, -.011),
                               (side * (.105 + i * .018), -.171 + i * .105, -.071),
                               .009, .008, lambda _: shadow, 5, 2))
    assemble(name, parts)

    for side, wing in ((-1, "LeftWing"), (1, "RightWing")):
        hinge = (.048, -.075, .008)
        lobes = [
            scale_wing("Forewing", side, hinge, (.043, -.074), fore, .012, roof, fore_paint, fore_marks),
            scale_wing("Hindwing", side, hinge, (.051, .056), hind, -.029, roof, hind_paint, hind_marks),
        ]
        assemble(wing, lobes, (side * hinge[0], hinge[1], hinge[2]))
    export()


def scale_wing(name, side, hinge, root, outline, level, roof, paint, marks):
    points, colors, faces = [], [], []
    radii = (.025, .18, .34, .49, .64, .78, .88, .956, 1)
    root = Vector(root)
    edge = list(map(Vector, outline))
    stations = []
    for i, (a, b) in enumerate(zip(edge, edge[1:])):
        divisions = 3 if (a - b).length > .18 else 2
        stations.extend((a.lerp(b, j / divisions), i + j / divisions) for j in range(divisions))
    stations.append((edge[-1], len(edge) - 1))
    vein_color = rgb("514b44")
    for tip, sector in stations:
        u = sector / (len(edge) - 1)
        vein = .037 * max(0, cos(sector * tau / 3)) ** 14
        for r in radii:
            x, y = root.lerp(tip, r)
            z = level + .028 * sin(pi * r) * sin(pi * u) + .015 * r * r
            points.append((x, y, z))
            pigment = blend(paint(x, y, r, u), vein_color, vein * sin(pi * r))
            colors.append(shade(pigment, Vector((x, y, z)), .019))
    stride = len(radii)
    for i in range(len(stations) - 1):
        for j in range(stride - 1):
            v = i * stride + j
            faces.append((v, v + 1, v + stride + 1, v + stride))

    if marks:
        surface = BVHTree.FromPolygons(points, faces)
        for layer, (mark, color) in enumerate(marks):
            start = len(points)
            outline = []
            for x, y in mark:
                hit, _, _, _ = surface.ray_cast((x, y, 2), (0, 0, -1))
                if hit is None:
                    raise ValueError(f"{name} pigment lies outside the wing at {(x, y)}")
                outline.append(Vector((x, y, hit.z + .006 + .0015 * layer)))
            points.extend(outline)
            colors.extend([color] * len(outline))
            faces.extend(tuple(start + index for index in tri) for tri in tessellate_polygon([outline]))

    # A shallow roof at the pivots lets moths lower the wings around the abdomen.
    fold_cos, fold_sin = cos(roof), sin(roof)
    hx, _, hz = hinge
    folded = [(side * (hx + (x - hx) * fold_cos + (z - hz) * fold_sin),
               y, hz - (x - hx) * fold_sin + (z - hz) * fold_cos) for x, y, z in points]
    swatches = iter(colors)
    return mesh(name, folded, faces if side == 1 else [face[::-1] for face in faces], lambda _: next(swatches))
