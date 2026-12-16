from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import lit, rgb

# The wood a gale brings down, as every piece made from it draws it: grey-brown bark in a few tones, the pale wood of a
# snapped end, and the jute twine that ties it.
BARK = [rgb(c) for c in (0x6e5743, 0x5c4736, 0x7d6650, 0x54412f, 0x8a7258)]
SNAP = rgb(0xd2bb8e)
TWINE = rgb(0xc2a46a)
LEAF = [rgb(c) for c in (0x9a6a34, 0xb0803c, 0x7a5a32, 0x8e7040)]
SIDE = Vector((1, 0, 0))


def frame(axis):
    """Two directions square to `axis` and to each other."""
    across = axis.cross(Vector((0, 1, 0)) if abs(axis.normalized().y) < .9 else SIDE).normalized()
    return across, across.cross(axis.normalized())


def stick(piece, a, b, radius, bend=.03, twigs=1, snapped=True, sides=6, color=None):
    """A stick from `a` to `b`, `radius` thick at `a` and tapering, crooked along its length, with the pale wood of a
    snapped end at `a` and `twigs` side shoots off it. Returns the points it runs through."""
    pick = piece.random
    a, b = Vector(a), Vector(b)
    axis = b - a
    across, up = frame(axis)
    color = color or pick.choice(BARK)
    points = [a + axis * (k / 4) + (across * pick.uniform(-1, 1) + up * pick.uniform(-1, 1)) * bend * sin(pi * k / 4)
              for k in range(5)]
    flat = Vector((0, 1, 0)) if abs(axis.normalized().y) < .9 else SIDE
    piece.tube(points, [radius * (1 - .4 * k / 4) for k in range(5)], color, sides=sides, flat=flat)
    if snapped:
        end = axis.normalized()
        piece.tube([a - end * .003, a + end * .004], [radius * .82, radius * .82], SNAP, sides=sides, flat=flat)
    for _ in range(twigs):
        t = pick.uniform(.35, .7)
        root = points[round(t * 4)]
        turn = Matrix.Rotation(pick.uniform(.45, .8) * pick.choice((-1, 1)), 4, up) @ Matrix.Rotation(pick.uniform(-.5, .5), 4, axis)
        tip = root + (turn @ axis.normalized()) * axis.length * pick.uniform(.18, .3)
        piece.tube([root, (root + tip) / 2 + up * .01, tip], [radius * .45, radius * .32, radius * .15], color, sides=4, flat=flat)
    return points


def lash(piece, at, axis, radius, turns=3):
    """Twine wound `turns` times round a stick `radius` thick at `at`, along `axis`."""
    at, axis = Vector(at), Vector(axis).normalized()
    across, up = frame(axis)
    for k in range(turns):
        middle = at + axis * (k - (turns - 1) / 2) * .009
        ring = [middle + (radius + .004) * (cos(tau * i / 8) * across + sin(tau * i / 8) * up) for i in range(9)]
        piece.tube(ring, [.0045] * 9, lit(TWINE, 1 - .06 * k), sides=4, flat=axis)


def litter(piece, count, reach, depth=.8):
    """Dead leaves scattered on the ground within `reach` of the middle."""
    pick = piece.random
    for _ in range(count):
        a = pick.uniform(0, tau)
        d = pick.uniform(.08, reach)
        s = pick.uniform(.022, .036)
        piece.slab([(-s, 0), (0, -s * .45), (s, 0), (0, s * .45)], .004, (cos(a) * d, .005, sin(a) * d * depth), pick.choice(LEAF),
                   Matrix.Rotation(pi / 2 + pick.uniform(-.2, .2), 4, "X") @ Matrix.Rotation(pick.uniform(0, pi), 4, "Z"), shade=(.85, 1.1))
