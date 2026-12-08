import sys
from pathlib import Path
from math import cos, sin, tau
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import assemble, blend, export, mesh, orb, quill, rgb, shade

ink, cream, amber, copper = map(rgb, ("2e2125", "fff0d4", "ffa02d", "d85520"))


def body_paint(p):
    return shade(blend(ink, rgb("7b655c"), max(0, cos(p.y * 115)) ** 10 * .45), p, .019)


parts = [
    quill("Tapered abdomen", (0, -.15, .007), (0, .48, -.02), .048, .042, body_paint, 10, 5),
    orb("Thorax", (0, -.07, .018), (.081, .146, .067), body_paint, 12, 6),
    orb("Head", (0, -.206, .033), (.051, .053, .049), lambda _: ink, 10, 4),
]
for side in (-1, 1):
    points = [(side * .028, -.237, .055), (side * .08, -.347, .112), (side * .121, -.473, .123)]
    for start, end in zip(points, points[1:]):
        d = Vector(end) - Vector(start)
        parts.append(quill("Antenna", Vector(start) - .12 * d, Vector(end) + .1 * d,
                           .009, .008, lambda _: ink, 5, 1))
    parts.append(orb("Antenna club", points[-1], (.014, .022, .012), lambda _: ink, 6, 3))
    for i in range(3):
        parts.append(quill("Leg", (side * .022, i * .064 - .12, -.01),
                           (side * (.11 + i * .016), i * .104 - .18, -.064),
                           .008, .008, lambda _: ink, 5, 1))
assemble("Monarch", parts)


# Each lobe has rings aligned with the major veins so pigment stays sharp at low mesh density.
def lobe(side, root, edge, z, warm):
    points, faces, colors = [], [], []
    root = Vector(root)
    inner = .72 if warm else .79
    radial = [0.02, .49, inner - .025, inner, 1]
    for i, point in enumerate(edge[:-1]):
        a, b = Vector(point), Vector(edge[i + 1])
        for across in (0, .10, .5, .90):
            outline = a.lerp(b, across)
            for r in radial:
                p = root.lerp(outline, r)
                p.y -= .025 * sin(r * tau) * sin(p.x * 4)
                height = z + .034 * sin(r * 2.8) * sin(p.x * 2.6)
                points.append((side * p.x, p.y, height))
                wash = .55 + .22 * cos(2.6 * i) + .20 * cos(23 * p.y + i)
                orange = shade(blend(amber, copper, wash if warm else wash * .53),
                               Vector((p.x, p.y, height)), .031)
                colors.append(ink if r >= inner or across == 0 or r < .03 else orange)
    outline = Vector(edge[-1])
    for r in radial:
        p = root.lerp(outline, r)
        points.append((side * p.x, p.y, z + .034 * sin(r * 2.8) * sin(p.x * 2.6)))
        colors.append(ink)
    rows = len(points) // len(radial)
    for row in range(rows - 1):
        for col in range(len(radial) - 1):
            i = row * len(radial) + col
            faces.append((i, i + 1, i + 1 + len(radial), i + len(radial)))

    # The white spots sit in two uneven rows in the black margin.
    for i in range(1, len(edge) - 1):
        a, b = Vector(edge[i]), Vector(edge[i + 1])
        for across, r, radius in ((.28, .89, .021), (.73, .93, .017)):
            p = root.lerp(a.lerp(b, across), r)
            height = z + .034 * sin(r * 2.8) * sin(p.x * 2.6)
            for layer in (-1, 1):
                center = len(points)
                for j in range(4):
                    angle = (j + .5) * tau / 4
                    points.append((side * (p.x + radius * cos(angle)), p.y + radius * .80 * sin(angle),
                                   height + layer * .006))
                faces.append(tuple(range(center, center + 4)))
                colors.extend([cream] * 4)
    swatches = iter(colors)
    return mesh("Forewing" if warm else "Hindwing", points, faces, lambda _: next(swatches))


for side, name in ((1, "RightWing"), (-1, "LeftWing")):
    fore = lobe(side, (.045, -.075), [
        (.08, -.166), (.32, -.38), (.63, -.534), (.99, -.603),
        (1.023, -.55), (.98, -.39), (.87, -.215), (.70, -.07), (.47, .052), (.10, .083),
    ], .003, True)
    hind = lobe(side, (.057, .03), [
        (.22, -.052), (.45, -.10), (.63, -.052), (.72, .087), (.716, .249),
        (.63, .389), (.49, .494), (.34, .546), (.203, .512), (.106, .403), (.065, .241),
    ], -.024, False)
    assemble(name, [fore, hind], (side * .047, -.073, 0))
export()
