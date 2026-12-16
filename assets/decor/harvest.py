from math import cos, pi, sin, tau

from mathutils import Vector

from kit import UP, lit

STEM = (.42, .46, .24)


# Faces turned so each looks away from the point `inside` gives for it.
def outward(vertices, faces, inside):
    turned = []
    for face in faces:
        a, b, c = (vertices[i] for i in face[:3])
        middle = sum((vertices[i] for i in face), Vector()) / len(face)
        turned.append(face if (b - a).cross(c - a).dot(middle - inside(middle)) >= 0 else face[::-1])
    return turned


# A smooth path through `points`, `steps` segments between each pair.
def curve(points, steps):
    points = [Vector(p) for p in points]
    ends = [2 * points[0] - points[1], *points, 2 * points[-1] - points[-2]]
    path = []
    for k in range(1, len(ends) - 2):
        p0, p1, p2, p3 = ends[k - 1:k + 3]
        for s in range(steps):
            t = s / steps
            path.append(.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    return path + [points[-1]]


# A strip of cloth `thick` deep laid along `path`, reaching from `a0` to `a1` along `across`, its edges lifted by `cup`
# at `half` from the middle so it sags into a hollow.
def cloth(piece, path, across, a0, a1, color, thick=.012, cup=0, half=1, part="Body"):
    across = Vector(across).normalized()
    vertices, faces = [], []
    color = piece.tone(color, .03)
    for k, point in enumerate(path):
        tangent = (path[min(k + 1, len(path) - 1)] - path[max(0, k - 1)]).normalized()
        normal = tangent.cross(across).normalized()
        if normal.dot(UP) < 0:
            normal = -normal
        for a in (a0, a1):
            lift = normal * cup * (a / half) ** 2
            for side in (1, -1):
                vertices.append(point + across * a + lift + normal * side * thick / 2)
        if k:
            n = 4 * k
            faces.extend(((n - 4, n - 2, n + 2, n), (n - 3, n + 1, n + 3, n - 1), (n - 4, n, n + 1, n - 3), (n - 2, n - 1, n + 3, n + 2)))
    last = len(vertices) - 4
    faces.extend(((0, 1, 3, 2), (last, last + 2, last + 3, last + 1)))
    centres = [sum(vertices[4 * k:4 * k + 4], Vector()) / 4 for k in range(len(path))]
    nearest = lambda p: min(centres, key=lambda c: (c - p).length_squared)
    colors = [lit(color, 1.02 if k % 2 == 0 else .84) for k in range(len(vertices))]
    piece.surface(vertices, outward(vertices, faces, nearest), colors, part, smooth=True)


# A ring `radius` round `centre` in the plane of `a` and `b`, its section `thick` round.
def ring(piece, centre, a, b, radius, thick, color, segments=20, sides=6, part="Body"):
    centre, a, b = Vector(centre), Vector(a).normalized(), Vector(b).normalized()
    axis = a.cross(b)
    vertices, faces, colors = [], [], []
    for i in range(segments):
        u = tau * i / segments
        out = a * cos(u) + b * sin(u)
        for j in range(sides):
            v = tau * j / sides
            vertices.append(centre + out * (radius + thick * cos(v)) + axis * thick * sin(v))
            colors.append(lit(color, .85 + .25 * max(0, cos(v - .6))))
            i1, j1 = (i + 1) % segments, (j + 1) % sides
            faces.append((i * sides + j, i1 * sides + j, i1 * sides + j1, i * sides + j1))
    core = lambda p: centre + ((p - centre) - axis * (p - centre).dot(axis)).normalized() * radius
    piece.surface(vertices, outward(vertices, faces, core), colors, part, smooth=True)


# A ribbed pumpkin standing on `at`, `r` across its widest, its lobes darker in their grooves and its top dimpled round
# a curled stem.
def pumpkin(piece, at, r, color, lobes=10, rings=6, lean=(.04, .02), part="Body"):
    at = Vector(at)
    sides = lobes * 2
    tall = r * .72
    middle = at + Vector((0, tall, 0))
    vertices, colors = [at + Vector((0, tall * .12, 0))], [lit(color, .55)]
    for k in range(1, rings + 1):
        angle = pi * k / (rings + 1) - pi / 2
        for i in range(sides):
            around = tau * i / sides
            ridge = .5 + .5 * cos(lobes * around)
            spread = r * cos(angle) * (1 - .09 * (1 - ridge)) * piece.random.uniform(.99, 1.01)
            y = tall * sin(angle) * (1 - .25 * abs(sin(angle)) ** 6)
            vertices.append(middle + Vector((spread * cos(around), y, spread * sin(around))))
            colors.append(lit(color, (.7 + .3 * ridge) * (.78 + .32 * k / rings)))
    vertices.append(middle + Vector((0, tall * .82, 0)))
    colors.append(lit(color, .6))
    last = len(vertices) - 1
    faces = []
    for i in range(sides):
        after = (i + 1) % sides
        faces.extend(((0, 1 + i, 1 + after), (last, last - sides + after, last - sides + i)))
        for start in range(1, last - sides, sides):
            faces.append((start + i, start + sides + i, start + sides + after, start + after))
    piece.surface(vertices, outward(vertices, faces, lambda p: middle), colors, part, smooth=True)
    top = middle + Vector((0, tall * .8, 0))
    piece.tube([top, top + Vector((lean[0] * .4, r * .18, lean[1] * .4)), top + Vector((lean[0], r * .3, lean[1]))],
               [r * .1, r * .08, r * .065], STEM, sides=5, part=part, flat=Vector((1, 0, 0)))
