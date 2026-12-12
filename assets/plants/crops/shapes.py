import os
from math import atan2, cos, hypot, pi, sin, tau
from pathlib import Path

import bpy
from mathutils import Vector

from kit import STAGES, UP, Plant, mix, rgb

ORIGIN = Vector((0, 0, 0))
GOLDEN = pi * (3 - 5 ** .5)

OVAL = lambda t: sin(pi * t ** .8) ** .6
LANCE = lambda t: sin(pi * t ** .65) ** .9
ROUND = lambda t: sin(pi * t ** 1.1) ** .45
HEART = lambda t: sin(pi * t ** .7) ** .6
SPOON = lambda t: sin(pi * t ** 1.5) ** .55
STRAP = lambda t: (1 - t ** 4) ** .5
NEEDLE = lambda t: (1 - t ** 2) ** .3
PETAL = lambda t: sin(pi * t ** 1.25) ** .5


def palette(dark, light):
    return rgb(dark), rgb(light)


def clamp(value, low=0., high=1.):
    return min(high, max(low, value))


def wash(colour, p, strength=.045):
    grain = sin(61 * p.x + 23 * p.z) * sin(53 * p.y - 29 * p.z) + .55 * sin(19 * p.x + 17 * p.y + 13 * p.z)
    return tuple(clamp(c + grain * strength) for c in colour)


class Crop(Plant):
    def __init__(self):
        super().__init__()
        self.gloss = Plant()

    def export(self, path):
        points = self.vertices + self.gloss.vertices
        top = max(.25, max(p.z for p in points))
        reach = max(.15, max(hypot(p.x, p.y) for p in points))
        for layer, depth in ((self, .4), (self.gloss, .22)):
            layer.pigments = [tuple(c * (1 - depth * (1 - clamp(.18 + .95 * p.z / top + .45 * hypot(p.x, p.y) / reach)))
                                    for c in colour) for p, colour in zip(layer.vertices, layer.pigments)]
        for layer, name, roughness in ((self, "Foliage", .78), (self.gloss, "Fruit", .32)):
            if layer.vertices:
                link(layer, name, roughness)
        bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_all_vertex_colors=True)


def link(layer, name, roughness):
    data = bpy.data.meshes.new(name)
    data.from_pydata(layer.vertices, [], layer.faces)
    data.update()
    colours = data.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain="POINT")
    for swatch, pigment in zip(colours.data, layer.pigments):
        swatch.color_srgb = (*pigment, 1)
    for face in data.polygons:
        face.use_smooth = True
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    surface = material.node_tree.nodes.get("Principled BSDF")
    surface.inputs["Roughness"].default_value = roughness
    colour = material.node_tree.nodes.new("ShaderNodeVertexColor")
    colour.layer_name = colours.name
    material.node_tree.links.new(colour.outputs["Color"], surface.inputs["Base Color"])
    data.materials.append(material)
    bpy.context.collection.objects.link(bpy.data.objects.new(name, data))


def grow(build, fruiting=False):
    variants = (*STAGES, "growing-fruit", "blooming-fruit") if fruiting else STAGES
    for variant in variants:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        crop = Crop()
        stage, _, look = variant.partition("-")
        build(crop, stage, look == "fruit")
        crop.export(Path(os.environ["PLANT_GLBS"]) / f"{variant}.glb")


def heading(angle, pitch):
    return Vector((cos(angle) * cos(pitch), sin(angle) * cos(pitch), sin(pitch)))


def frame(direction):
    flat = Vector((direction.x, direction.y, 0))
    flat = flat.normalized() if flat.length > 1e-4 else Vector((1, 0, 0))
    return flat, Vector((-flat.y, flat.x, 0)), atan2(direction.z, hypot(direction.x, direction.y))


def leaf(target, base, direction, length, width, colours, shape=OVAL, rows=6, cols=2, droop=.6, cup=.25,
         ruffle=0., waves=None, teeth=0., twist=0., vein=.28, tint=0., seed=0., rib=None, rounding=1.8, frill=0.):
    forward, across, pitch = frame(direction)
    dark, light = colours
    waves = rows / 5 if waves is None else waves
    fine = 32
    trace, point = [], Vector(base)
    for h in range(fine + 1):
        trace.append(point.copy())
        bend = pitch - droop * ((h + .5) / fine) ** 1.4
        point = point + (cos(bend) * forward + sin(bend) * UP) * (length / fine)

    def station(t):
        x = t * fine
        k = min(int(x), fine - 1)
        bend = pitch - droop * t ** 1.4
        normal = -sin(bend) * forward + cos(bend) * UP
        turn = twist * t
        return (trace[k].lerp(trace[k + 1], x - k), cos(turn) * across + sin(turn) * normal,
                -sin(turn) * across + cos(turn) * normal)

    verts, pigments = [], []

    def put(t, s, inset=1., lift=0.):
        centre, side, normal = station(t)
        half = .5 * width * shape(max(t, .03)) * inset
        ripple = ruffle * abs(s) ** 1.6 * sin(waves * tau * t + seed * 1.7 + 1.4 * s) + lift
        p = centre + side * (s * half) + normal * (half * (cup * s * s + ripple))
        midrib = max(0, 1 - abs(s) * 3.2)
        tone = .1 + .55 * t ** .8 + vein * midrib + .12 * s * s + tint + .1 * ripple
        colour = mix(dark, light, clamp(tone + .06 * sin(seed + 7 * t + 3 * s)))
        if rib:
            colour = mix(colour, mix(*rib, .3 + .5 * t), midrib ** 1.5 * (1 - .7 * t))
        verts.append(p)
        pigments.append(wash(colour, p))
        return len(verts) - 1

    spots = [1 - (1 - i / rows) ** rounding for i in range(rows + 1)]
    grid = [[put(spots[i], j / cols) for j in range(-cols, cols + 1)] for i in range(rows)]
    tip = put(1., 0)
    faces = []
    for i in range(rows - 1):
        a, b = grid[i], grid[i + 1]
        notch = (spots[i] + spots[i + 1]) / 2
        for j in range(2 * cols):
            if teeth and j == 0:
                n = put(notch, -1, 1 - teeth, frill * (1 if i % 2 else -1))
                faces.extend(((a[0], n, a[1]), (n, b[0], b[1]), (n, b[1], a[1])))
            elif teeth and j == 2 * cols - 1:
                n = put(notch, 1, 1 - teeth, frill * (-1 if i % 2 else 1))
                faces.extend(((a[j], b[j], n), (b[j], b[j + 1], n), (a[j], n, a[j + 1])))
            else:
                faces.append((a[j], b[j], b[j + 1], a[j + 1]))
    faces.extend((grid[-1][j], tip, grid[-1][j + 1]) for j in range(2 * cols))
    target.surface(verts, faces, pigments)
    return [station(i / rows)[0] for i in range(rows + 1)]


def fan(target, base, direction, size, colours, lobes=5, depth=.35, spread=2.5, rings=3, per_lobe=4,
        dome=.15, wave=.04, mottle=None, vein=.3, tint=0., seed=0., point=1.6):
    forward, across, pitch = frame(direction)
    normal = -sin(pitch) * forward + cos(pitch) * UP
    forward = cos(pitch) * forward + sin(pitch) * UP
    dark, light = colours
    count = lobes * per_lobe + 1
    verts = [Vector(base)]
    pigments = [wash(mix(dark, light, .35 + tint), base)]
    for r in range(1, rings + 1):
        ring = r / rings
        for k in range(count):
            u = k / (count - 1)
            theta = -spread + 2 * spread * u
            phase = (u * lobes) % 1
            lobe = 1 - depth * (1 - sin(pi * phase) ** point)
            reach = size * lobe * (.72 + .28 * cos(theta / spread * pi / 2)) * ring
            lift = size * (-dome * ring * ring + wave * ring ** 3 * sin(theta * 9 + seed))
            p = base + reach * (cos(theta) * forward + sin(theta) * across) + lift * normal
            veins = max(0, 1 - abs(phase - .5) * 9) * (1 - .5 * ring)
            tone = .22 + .38 * ring + vein * veins + tint + .05 * sin(seed + 5 * theta)
            colour = mix(dark, light, clamp(tone))
            if mottle and .3 < ring < .9:
                colour = mix(colour, mottle, .55 * max(0, 1 - abs(phase - .5) * 4.5))
            verts.append(p)
            pigments.append(wash(colour, p))
    faces = [(0, 1 + k, 2 + k) for k in range(count - 1)]
    for r in range(rings - 1):
        a = 1 + r * count
        faces.extend((a + k, a + count + k, a + count + k + 1, a + k + 1) for k in range(count - 1))
    target.surface(verts, faces, pigments)


def sweep(target, path, radii, colours, sides=6, flat=1., ribs=0, rib=0., paint=None, cap=True):
    path = [Vector(p) for p in path]
    count = len(path)
    tangents = [(path[min(k + 1, count - 1)] - path[max(k - 1, 0)]).normalized() for k in range(count)]
    side = tangents[0].cross(UP if abs(tangents[0].z) < .9 else Vector((1, 0, 0))).normalized()
    dark, light = colours
    verts, pigments, rings = [], [], []

    def colour(u, v, p):
        if paint:
            return paint(u, v, p)
        return wash(mix(dark, light, clamp(.3 + .3 * cos(tau * v + .9) + .25 * u)), p)

    for k, (p, r, tangent) in enumerate(zip(path, radii, tangents)):
        side = (side - tangent * side.dot(tangent)).normalized()
        other = tangent.cross(side)
        u = k / (count - 1)
        if r <= 1e-5:
            rings.append([len(verts)])
            verts.append(p)
            pigments.append(colour(u, 0., p))
            continue
        ring = []
        for i in range(sides):
            theta = tau * i / sides
            width = r * (1 - rib * (1 - abs(cos(ribs * theta / 2)) ** .6)) if ribs else r
            q = p + width * (cos(theta) * side + flat * sin(theta) * other)
            ring.append(len(verts))
            verts.append(q)
            pigments.append(colour(u, i / sides, q))
        rings.append(ring)
    if cap:
        for end, k in ((0, 0), (-1, count - 1)):
            if len(rings[end]) > 1:
                centre = len(verts)
                verts.append(path[k])
                pigments.append(colour(k / (count - 1), 0., path[k]))
                if end == 0:
                    rings.insert(0, [centre])
                else:
                    rings.append([centre])
    faces = []
    for a, b in zip(rings, rings[1:]):
        if len(a) == 1 and len(b) == 1:
            continue
        if len(a) == 1:
            faces.extend((a[0], b[(i + 1) % len(b)], b[i]) for i in range(len(b)))
        elif len(b) == 1:
            faces.extend((a[i], a[(i + 1) % len(a)], b[0]) for i in range(len(a)))
        else:
            faces.extend((a[i], a[(i + 1) % len(a)], b[(i + 1) % len(b)], b[i]) for i in range(len(a)))
    target.surface(verts, faces, pigments)
    return [[verts[i] for i in ring] for ring in rings]


def curve(points, steps=3):
    points = [Vector(p) for p in points]
    ends = [2 * points[0] - points[1], *points, 2 * points[-1] - points[-2]]
    out = []
    for k in range(1, len(ends) - 2):
        p0, p1, p2, p3 = ends[k - 1:k + 3]
        for s in range(steps):
            t = s / steps
            out.append(.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
                             (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    out.append(points[-1])
    return out


def stalk(target, points, base, tip, colours, sides=5, steps=2):
    path = curve(points, steps) if steps > 1 and len(points) > 2 else [Vector(p) for p in points]
    last = len(path) - 1
    sweep(target, path, [base + (tip - base) * k / last for k in range(last + 1)], colours, sides)
    return path


def orb(target, centre, radius, colours, height=1., sides=10, rings=6, axis=UP, ribs=0, rib=0., dimple=0.,
        taper=0., flat=1., paint=None):
    path, radii = [], []
    for k in range(rings + 1):
        phi = pi * k / rings
        z = -cos(phi)
        if k == rings:
            z -= dimple
        path.append(centre + axis * (radius * height * z))
        radii.append(0 if k in (0, rings) else radius * sin(phi) * (1 + taper * z))
    return sweep(target, path, radii, colours, sides, flat, ribs, rib, paint)


def calyx(target, top, axis, size, colours, count=5, droop=.5, seed=0.):
    forward, across, _ = frame(axis)
    dark, light = colours
    verts, pigments = [top + axis * size * .08], [dark]
    for i in range(2 * count):
        angle = seed + pi * i / count
        reach = size * (1 if i % 2 == 0 else .3)
        p = top + reach * (cos(angle) * forward + sin(angle) * across) - axis * (droop * reach * (i % 2 == 0))
        verts.append(p)
        pigments.append(wash(mix(dark, light, .75 if i % 2 == 0 else .35), p))
    target.surface(verts, [(0, 1 + i, 1 + (i + 1) % (2 * count)) for i in range(2 * count)], pigments)


def star(target, centre, facing, size, petal, heart, count=5, reflex=.9, seed=0.):
    forward, across, _ = frame(facing)
    for i in range(count):
        angle = seed + tau * i / count
        out = cos(angle) * forward + sin(angle) * across
        leaf(target, centre, (out + facing * .7).normalized(), size, size * .38, petal, LANCE, rows=2, cols=1,
             droop=reflex, cup=.3, vein=.05, seed=i)
    orb(target, centre + facing * size * .12, size * .2, heart, 2.2, sides=5, rings=2, axis=facing)


def blossom(target, centre, facing, size, petal, heart, count=5, cup=.5, seed=0., heart_detail=(6, 3)):
    forward, across, _ = frame(facing)
    for i in range(count):
        angle = seed + tau * i / count
        out = cos(angle) * forward + sin(angle) * across
        leaf(target, centre, (out + facing * cup).normalized(), size, size * .9, petal, PETAL, rows=3, cols=1,
             droop=.25, cup=.35, vein=-.05, seed=i)
    orb(target, centre + facing * size * .08, size * .3, heart, .7, sides=heart_detail[0], rings=heart_detail[1],
        axis=facing)


def trumpet(target, base, facing, length, petal, sides=10, lobes=5):
    forward, across, pitch = frame(facing)
    normal = -sin(pitch) * forward + cos(pitch) * UP
    dark, light = petal
    rows = 4
    verts, pigments, faces = [], [], []
    for r in range(rows + 1):
        t = r / rows
        radius = length * (.08 + .44 * t ** 2.2)
        for i in range(sides):
            theta = tau * i / sides
            rim = 1 + (.22 * cos(lobes * theta) if r == rows else 0)
            p = base + facing * (length * t) + radius * rim * (cos(theta) * across + sin(theta) * normal)
            if r == rows:
                p += facing * (length * .1 * cos(lobes * theta))
            verts.append(p)
            pigments.append(wash(mix(dark, light, clamp(.2 + .8 * t + .1 * cos(lobes * theta))), p))
    for r in range(rows):
        faces.extend((r * sides + i, r * sides + (i + 1) % sides, (r + 1) * sides + (i + 1) % sides,
                      (r + 1) * sides + i) for i in range(sides))
    target.surface(verts, faces, pigments)


def seeds(target, rings, centre, size, colour, every=2):
    for k, ring in enumerate(rings[1:-1], 1):
        for i, p in enumerate(ring):
            if (i + k) % every:
                continue
            q = ring[(i + 1) % len(ring)]
            spot = (p + q) / 2
            out = (spot - centre).normalized()
            tangent = (q - p).normalized()
            other = out.cross(tangent)
            lift = spot + out * size * .35
            target.surface([lift + tangent * size, lift - tangent * size * .5 + other * size * .8,
                            lift - tangent * size * .5 - other * size * .8], [(0, 1, 2)], [colour] * 3)


def stake(target, height, colours=None, offset=(.07, .05)):
    colours = colours or palette("6b4a30", "b08a5e")
    x, y = offset
    sweep(target, [(x, y, -.02), (x, y, height * .97), (x, y, height)], [.022, .022, .012], colours, sides=4)
    return Vector((x, y, 0))


def tie(target, at, around, colours=None):
    colours = colours or palette("a88d5c", "e4cf9a")
    middle = (at + around) / 2
    gap = (around - at)
    half = gap.length / 2 + .02
    gap.z = 0
    gap = gap.normalized()
    side = Vector((-gap.y, gap.x, 0))
    path = [middle + gap * (half * cos(a)) + side * (.022 * sin(a)) for a in (tau * i / 8 for i in range(9))]
    sweep(target, path, [.006] * 9, colours, sides=3, cap=False)


def umbel(target, top, size, rays_colours, floret, rays=8, dome=.35, seed=0.):
    for i in range(rays):
        angle = seed + i * GOLDEN * 1.0 + i * tau / rays
        reach = size * (.55 + .45 * ((i * 7) % 5) / 4)
        end = top + Vector((cos(angle) * reach, sin(angle) * reach, size * dome * (1 - (reach / size) ** 2) + size * .25))
        sweep(target, [top, end], [size * .03, size * .02], rays_colours, sides=3, cap=False)
        orb(target, end, size * .2, floret, .45, sides=6, rings=3,
            paint=lambda u, v, p: wash(mix(*floret, .3 + .7 * u + .25 * sin(v * 40 + u * 9)), p, .08))
    orb(target, top + UP * size * .3, size * .22, floret, .5, sides=6, rings=3)


def spike(target, base, direction, length, stem, floret, whorls=5, width=.25, petals=None):
    tip = base + direction * length
    sweep(target, [base, tip], [length * .03, length * .015], stem, sides=4)
    for k in range(whorls):
        t = .25 + .75 * k / max(whorls - 1, 1)
        at = base.lerp(tip, t)
        r = length * width * (1.15 - .6 * t)
        orb(target, at, r, floret, .6, sides=6, rings=3, axis=direction,
            paint=lambda u, v, p: wash(mix(*floret, .25 + .6 * u + .3 * sin(v * tau * 6)), p, .07))


def pod(target, start, direction, length, width, colours, bend=.15, flat=.6, bumps=0, sides=6, curl=None, steps=7):
    forward, across, pitch = frame(direction)
    normal = -sin(pitch) * forward + cos(pitch) * UP
    path, radii = [], []
    for k in range(steps + 1):
        t = k / steps
        path.append(start + direction * (length * t) + (curl or normal) * (bend * length * sin(pi * t)))
        swell = sin(pi * min(1, t * 1.15) ** .8) ** .5 if k < steps else 0
        if bumps:
            swell *= .82 + .18 * abs(sin(bumps * pi * t))
        radii.append(width * swell if 0 < k < steps else 0)
    sweep(target, path, radii, colours, sides, flat=flat)
