import random

import numpy as np
from atlas import encode_png, grid, noise, smooth

SIZE = 1024
PAD = 6
# A painted cell averages LEVEL where it is solid, which the trees' paint makes up for.
LEVEL = .9
# Sprays of leaves, needles, twigs and blossom drawn from their stem at the bottom middle of the cell; a mass of leaves
# for the hidden middle of a crown; and bark, its fissures running up the whole width so it wraps round a limb.
CELLS = {
    "oak": (0, 0, 256, 256), "maple": (256, 0, 256, 256), "redbud": (512, 0, 256, 256), "apple": (768, 0, 256, 256),
    "pine": (0, 256, 256, 256), "cedar": (256, 256, 256, 256), "fir": (512, 256, 256, 256),
    "twigs": (768, 256, 256, 256), "blossom": (0, 512, 256, 256), "mass": (256, 512, 256, 256),
    "solid": (512, 512, 64, 64), "bark": (0, 768, 1024, 256),
}


def segment(x, y, a, b, radius, sharp):
    ax, ay = x - a[0], y - a[1]
    dx, dy = b[0] - a[0], b[1] - a[1]
    t = np.clip((ax * dx + ay * dy) / max(dx * dx + dy * dy, 1e-9), 0, 1)
    gap = np.hypot(ax - t * dx, ay - t * dy)
    return np.clip((radius * (1 - .6 * t) - gap) * sharp + .5, 0, 1), t


# Leaf outlines as a half-width at `s` of the way from stalk to tip, for an across distance `t` in leaf lengths.
def outline(kind, s, t):
    s = np.clip(s, 0, 1)
    if kind == "oak":
        width = .3 * np.sin(np.pi * s ** .75) ** .6 * (.58 + .42 * np.abs(np.cos(np.pi * 3.5 * s)) ** .5)
    elif kind == "redbud":
        width = .46 * np.sin(np.pi * s ** .5) ** .7 * (1 - .5 * np.exp(-(s / .06) ** 2))
    elif kind == "apple":
        width = .24 * np.sin(np.pi * s ** .85) ** .62 * (1 - .07 * ((s * 15) % 1))
    else:
        width = .22 * np.sin(np.pi * s ** .8) ** .7
    return width - np.abs(t)


def maple(x, y, base, heading, length, sharp):
    cx, cy = base[0] + np.cos(heading) * length * .32, base[1] + np.sin(heading) * length * .32
    r = np.hypot(x - cx, y - cy) / length
    a = np.arctan2(y - cy, x - cx) - heading
    a = (a + np.pi) % (2 * np.pi) - np.pi
    reach = np.full_like(r, .12)
    ribs = np.zeros_like(r)
    for at, size in ((0, .68), (.95, .58), (-.95, .58), (1.9, .36), (-1.9, .36)):
        lobe = np.exp(-((a - at) / .36) ** 2)
        reach = np.maximum(reach, .14 + (size - .14) * lobe)
        ribs = np.maximum(ribs, np.exp(-((a - at) * r / .02) ** 2))
    inside = np.clip((reach - r) * sharp * length + .5, 0, 1) * (np.abs(a) < 2.6)
    shade = .78 + .2 * r / .68 + .12 * ribs - .12 * smooth(.7, 1, r / reach)
    return inside, shade


def leaf(kind, x, y, base, heading, length, sharp):
    if kind == "maple":
        return maple(x, y, base, heading, length, sharp)
    dx, dy = x - base[0], y - base[1]
    s = (dx * np.cos(heading) + dy * np.sin(heading)) / length
    t = (-dx * np.sin(heading) + dy * np.cos(heading)) / length
    edge = outline(kind, s, t)
    inside = np.clip(edge * sharp * length + .5, 0, 1) * (s > 0) * (s < 1)
    across = np.abs(t) / np.maximum(edge + np.abs(t), 1e-3)
    vein = np.abs(((s - .7 * np.abs(t)) * 7) % 1 - .5)
    shade = .8 + .14 * s + .13 * np.exp(-(t / .018) ** 2) - .14 * across ** 2 + .05 * smooth(.42, .5, vein)
    return inside, shade


# A spray of leaves of `kind`: shoots fanning up from one stem, each with leaves on stalks along it and a cluster at
# its tip, every leaf turned and toned its own way, the lower ones laid down first so the upper overlap them.
def spray(kind, w, h):
    u, v = grid(w, h)
    x, y = u * .5, v
    sharp = w * 1.6
    rand = random.Random(kind)
    per, size = {"oak": (5, .22), "maple": (4, .27), "redbud": (4, .24), "apple": (6, .16)}[kind]
    alpha = np.zeros_like(x)
    g = np.full_like(x, .5)
    leaves = []
    for turn, reach in ((-.85, .5), (-.35, .68), (.12, .78), (.55, .64), (.95, .46)):
        heading = np.pi / 2 - turn + rand.uniform(-.08, .08)
        base = (0, .03)
        tip = (base[0] + np.cos(heading) * reach * .8, base[1] + np.sin(heading) * reach * .8)
        inside, _ = segment(x, y, base, tip, .008, sharp)
        alpha = np.maximum(alpha, inside)
        for k in range(per):
            share = .35 + .65 * k / per
            at = (base[0] + (tip[0] - base[0]) * share, base[1] + (tip[1] - base[1]) * share)
            side = 1 if (k + (kind == "maple")) % 2 else -1
            leaves.append((at, heading + side * rand.uniform(.6, 1.05), size * rand.uniform(.85, 1.1)))
        for k in range(2):
            leaves.append((tip, heading + (k - .5) * rand.uniform(.5, .8), size * rand.uniform(.95, 1.15)))
    leaves.sort(key=lambda leaf: leaf[0][1])
    for at, heading, length in leaves:
        dx, dy = np.cos(heading), np.sin(heading)
        room = min(length, (.48 - abs(at[0])) / max(abs(dx), .05) if dx * at[0] >= 0 else length,
                   (.48 + abs(at[0])) / max(abs(dx), .05), (.97 - at[1]) / max(dy, .05) if dy > 0 else length)
        stalk_end = (at[0] + dx * room * .1, at[1] + dy * room * .1)
        stalk, _ = segment(x, y, at, stalk_end, .005, sharp)
        inside, shade = leaf(kind, x, y, stalk_end, heading, room * .9, sharp)
        tone = rand.uniform(-.1, .1)
        g = np.where(np.maximum(stalk, inside) > alpha * .5, np.where(inside >= stalk, shade + tone, .55), g)
        alpha = np.maximum(alpha, np.maximum(stalk, inside))
    return g + .04 * noise(u, v, len(kind)), alpha


# Needle sprays: soft fascicles of five long needles for the pine, a flat comb of short needles on side shoots for the
# fir, and the cedar's rope-like shoots of tiny scale leaves branching in a fan.
def needles(kind, w, h):
    u, v = grid(w, h)
    x, y = u * .5, v
    sharp = w * 1.6
    rand = random.Random(kind)
    alpha = np.zeros_like(x)
    g = np.full_like(x, .55)

    def stroke(a, b, radius, tone):
        nonlocal g, alpha
        inside, t = segment(x, y, a, b, radius, sharp)
        g = np.where(inside > alpha * .6, tone + .22 * t, g)
        alpha = np.maximum(alpha, inside)

    if kind == "pine":
        stroke((0, .02), (.01, .9), .011, .5)
        for k in range(13):
            at = (.005, .1 + .065 * k)
            reach = .36 - .012 * k
            for n in range(5):
                turn = np.pi / 2 + (n - 2) * .5 + rand.uniform(-.15, .15)
                end = (at[0] + np.cos(turn) * reach * rand.uniform(.85, 1),
                       min(.97, at[1] + np.sin(turn) * reach * rand.uniform(.85, 1) - .04))
                end = (float(np.clip(end[0], -.46, .46)), end[1])
                stroke(at, end, .0055, .68 + rand.uniform(-.06, .06))
    elif kind == "fir":
        shoots = [((0, .02), (0, .92))] + [((0, .18 + .17 * k), (side * (.34 - .05 * k), .4 + .17 * k)) for k in range(4) for side in (-1, 1)]
        for a, b in shoots:
            stroke(a, b, .009, .48)
            dx, dy = b[0] - a[0], b[1] - a[1]
            length = np.hypot(dx, dy)
            for k in range(int(length / .016)):
                s = (k + .5) * .016 / length
                at = (a[0] + dx * s, a[1] + dy * s)
                for side in (-1, 1):
                    nx, ny = -dy / length * side, dx / length * side
                    reach = .055 * (1 - .4 * s)
                    end = (at[0] + (nx + dx / length * .5) * reach, at[1] + (ny + dy / length * .5) * reach)
                    stroke(at, end, .006, .72 + rand.uniform(-.05, .05))
    else:
        def shoot(a, heading, length, depth):
            points = [a]
            for k in range(6):
                heading += rand.uniform(-.12, .12)
                points.append((points[-1][0] + np.cos(heading) * length / 6, points[-1][1] + np.sin(heading) * length / 6))
            for k, (p, q) in enumerate(zip(points, points[1:])):
                stroke(p, q, (.026 - .006 * depth) * (1 - .08 * k), .66 + .04 * k)
            if depth < 3:
                for k in (1, 2, 3, 4, 5):
                    side = 1 if (k + depth) % 2 else -1
                    shoot(points[k], heading + side * rand.uniform(.5, .8), length * .5, depth + 1)

        for turn in (-.45, 0, .45):
            shoot((0, .02), np.pi / 2 + turn, .8 - .25 * abs(turn), 0)
    g = np.where(alpha > 0, g + .05 * np.sin(y * 230 + x * 90), g)
    return g + .03 * noise(u, v, len(kind) + 7), alpha


# A winter twig: a fan of forking twigs with buds at their tips, for a bare crown's fine ends.
def twigs(kind, w, h):
    u, v = grid(w, h)
    x, y = u * .5, v
    sharp = w * 1.6
    rand = random.Random(kind)
    alpha = np.zeros_like(x)
    g = np.full_like(x, .6)

    def fork(a, heading, length, radius, depth):
        nonlocal g, alpha
        b = (a[0] + np.cos(heading) * length, min(.97, a[1] + np.sin(heading) * length))
        b = (float(np.clip(b[0], -.47, .47)), b[1])
        inside, t = segment(x, y, a, b, radius, sharp)
        g = np.where(inside > alpha * .6, .62 + .25 * t, g)
        alpha = np.maximum(alpha, inside)
        if depth == 4:
            bud, _ = segment(x, y, b, b, radius * 1.8, sharp)
            g = np.where(bud > alpha * .6, .5, g)
            alpha = np.maximum(alpha, bud)
            return
        for side in (-1, 1):
            fork(b, heading + side * rand.uniform(.3, .55), length * rand.uniform(.6, .75), radius * .7, depth + 1)

    for turn in (-.5, 0, .5):
        fork((0, .02), np.pi / 2 + turn, .26, .013, 0)
    return g + .04 * noise(u, v, 61), alpha


# Blossom: clusters of five-petalled flowers along a short spur.
def blossom(kind, w, h):
    u, v = grid(w, h)
    x, y = u * .5, v
    sharp = w * 1.6
    rand = random.Random(kind)
    alpha, _ = segment(x, y, (0, .02), (.01, .7), .01, sharp)
    g = np.full_like(x, .6)
    for k in range(22):
        cx, cy = rand.uniform(-.34, .34), rand.uniform(.2, .84)
        radius = rand.uniform(.05, .07)
        r = np.hypot(x - cx, y - cy) / radius
        a = np.arctan2(y - cy, x - cx) + rand.random() * 6
        reach = .55 + .45 * np.abs(np.cos(a * 2.5)) ** .5
        inside = np.clip((reach - r) * sharp * radius + .5, 0, 1)
        shade = .9 + .1 * r - .3 * np.exp(-(r / .25) ** 2) + .03 * np.cos(a * 15)
        g = np.where(inside > alpha * .5, shade + rand.uniform(-.05, .03), g)
        alpha = np.maximum(alpha, inside)
    return g, alpha


# The inside of a crown, which no light reaches whole: small leaves crowded over darker gaps.
def mass(kind, w, h):
    u, v = grid(w, h)
    x, y = u * .5, v
    sharp = w * 1.6
    rand = random.Random(kind)
    g = .5 + .06 * noise(u, v, 67, 2)
    cover = np.zeros_like(x)
    for _ in range(160):
        at = (rand.uniform(-.5, .5), rand.uniform(0, 1))
        inside, shade = leaf("apple", x, y, at, rand.uniform(0, 6.3), rand.uniform(.12, .18), sharp)
        g = np.where(inside > cover, shade + rand.uniform(-.1, .06), g)
        cover = np.maximum(cover, inside)
    return g, np.ones_like(x)


# Bark: ridges split by dark fissures, wandering as they rise and wrapping round the full width.
def bark(kind, w, h):
    y, x = np.mgrid[0:h, 0:w].astype(float)
    s, t = (x + .5) / w, (y + .5) / h
    rand = np.random.default_rng(71)
    ridge = np.zeros_like(s)
    for count, weight in ((17, 1), (29, .6), (47, .35)):
        drift = sum(rand.uniform(.002, .005) / f * np.sin(2 * np.pi * (f * t + rand.uniform(0, 1))) for f in (1, 3, 7))
        ridge += weight * np.cos(2 * np.pi * count * (s + drift))
    ridge /= 1.95
    g = .58 + .34 * smooth(-.55, .35, ridge) + .08 * np.cos(2 * np.pi * (61 * s + 7 * t))
    g -= .12 * smooth(.6, .95, np.cos(2 * np.pi * (5 * s + 9 * t)) * np.cos(2 * np.pi * 23 * s))
    return g, np.ones_like(s)


PAINTERS = {
    **dict.fromkeys(("oak", "maple", "redbud", "apple"), spray),
    **dict.fromkeys(("pine", "cedar", "fir"), needles),
    "twigs": twigs, "blossom": blossom, "mass": mass, "bark": bark,
    "solid": lambda kind, w, h: (np.ones((h, w)), np.ones((h, w))),
}


def paint():
    value = np.full((SIZE, SIZE), .8)
    alpha = np.zeros((SIZE, SIZE))
    for name, (x, y, w, h) in CELLS.items():
        solid = name in {"mass", "bark", "solid"}
        inset = 0 if name == "bark" else PAD
        g, a = PAINTERS[name](name, w - 2 * inset, h - 2 * inset)
        for _ in range(3 if name != "solid" else 0):
            g = np.clip(g * LEVEL / np.clip(g, 0, 1)[a > .5].mean(), 0, 1)
        value[y + inset:y + h - inset, x + inset:x + w - inset] = g
        alpha[y + inset:y + h - inset, x + inset:x + w - inset] = 1 if solid else np.clip(a, 0, 1)
    return np.clip(value, 0, 1), alpha


def write_atlas(path):
    encode_png(path, *paint())


# The point `s` across and `t` up a cell, as a texture coordinate. Bark's `s` may run past 1: it wraps.
def uv(name, s, t):
    x, y, w, h = CELLS[name]
    inset = 0 if name == "bark" else PAD
    span = (h - 2 * inset) / SIZE
    if name == "bark":
        return s, 1 - (y + h) / SIZE + span * (.02 + .96 * t)
    return x / SIZE + inset / SIZE + (w - 2 * inset) / SIZE * s, 1 - (y + h) / SIZE + inset / SIZE + span * t
