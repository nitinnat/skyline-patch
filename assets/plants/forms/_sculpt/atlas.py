import struct
import zlib

import numpy as np

SIZE = 1024
PAD = 4
LEVEL = .9
CELLS = {
    "oval": (0, 0, 128, 256), "serrate": (128, 0, 128, 256), "lance": (256, 0, 128, 256),
    "heart": (384, 0, 128, 256), "round": (512, 0, 128, 256), "lobed": (640, 0, 128, 256),
    "compound": (768, 0, 128, 256), "paddle": (896, 0, 128, 256),
    "petal": (0, 256, 128, 256), "tepal": (128, 256, 128, 256), "ray": (256, 256, 128, 256),
    "floret": (384, 256, 128, 128), "blossom": (384, 384, 128, 128),
    "spines": (512, 256, 128, 128), "bud": (512, 384, 128, 128),
    "bark": (640, 256, 128, 256), "solid": (768, 256, 128, 256), "spray": (896, 256, 128, 256),
    "fern": (0, 512, 256, 512), "palm": (256, 512, 256, 512), "grass": (512, 512, 128, 512),
    "strap": (640, 512, 128, 512), "plume": (768, 512, 128, 512), "needle": (896, 512, 128, 512),
}


def smooth(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0, 1)
    return t * t * (3 - 2 * t)


def noise(u, v, seed, scale=1):
    rng = np.random.default_rng(seed)
    total = np.zeros_like(u)
    for octave in range(4):
        f = scale * 2 ** octave
        for _ in range(2):
            a, b, phase = rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(0, 6.3)
            total += np.sin((a * u + b * v) * f * 6 + phase) / 2 ** octave
    return total / 3


def grid(w, h):
    y, x = np.mgrid[0:h, 0:w].astype(float)
    return (x + .5) / w * 2 - 1, 1 - (y + .5) / h


def edge(width, across, sharp):
    return np.clip((width - np.abs(across)) * sharp + .5, 0, 1)


def leaf_shade(u, v, width, seed, *, veins=7, slope=.55, rib=.035, base=.86):
    inside = np.abs(u) / np.maximum(width, 1e-3)
    g = base + .12 * v - .09 * smooth(.55, 1, inside)
    g += .15 * np.exp(-(u / rib) ** 2) * (1 - .5 * v)
    vein = np.abs(((v - slope * np.abs(u)) * veins) % 1 - .5)
    g += .06 * smooth(.42, .5, vein) * (1 - inside) * (v > .04)
    g += .045 * noise(u, v, seed, 1.2)
    return g


def blade(kind, w, h):
    u, v = grid(w, h)
    sharp = w / 2.2
    if kind in {"oval", "serrate", "lance", "paddle"}:
        power = {"oval": .62, "serrate": .66, "lance": .9, "paddle": .45}[kind]
        width = np.sin(np.pi * np.clip(v, 0, 1) ** (.82 if kind != "lance" else .7)) ** power * .96
        if kind == "serrate":
            width *= 1 - .09 * ((v * 13) % 1) * (v > .12)
        if kind == "paddle":
            g = leaf_shade(u, v, width, 3, veins=16, slope=.32, rib=.05, base=.84)
            g += .07 * np.sign(u) * (1 - np.abs(u))
        else:
            g = leaf_shade(u, v, width, {"oval": 1, "serrate": 2, "lance": 4}[kind], veins=8 if kind != "lance" else 11,
                           slope=.6 if kind != "lance" else .9)
        return g, edge(width, u, sharp) * (v > .005) * (v < .998)
    if kind == "round":
        width = np.sqrt(np.clip(1 - (2 * v - 1.06) ** 2, 0, 1)) * .97
        r = np.hypot(u, v - .1)
        angle = np.arctan2(u, v - .1)
        g = .82 + .1 * v - .1 * smooth(.6, 1, np.abs(u) / np.maximum(width, 1e-3))
        g += .1 * np.exp(-((angle * 5 % 1 - .5) * 8) ** 2) * (r < .95)
        g += .04 * noise(u, v, 5)
        return g, edge(width, u, sharp)
    if kind == "heart":
        width = np.sin(np.pi * np.clip(v, 0, 1) ** .5) ** .62 * .97
        notch = np.abs(u) < .32 * (.14 - v) / .14
        g = leaf_shade(u, v - .1, width, 7, veins=6, slope=.45, rib=.04)
        return g, edge(width, u, sharp) * ~notch * (v < .995)
    if kind == "lobed":
        x, y = u * .5, v - .4
        r = np.hypot(x, y)
        a = np.arctan2(x, y)
        reach = np.full_like(r, .2)
        ribs = np.zeros_like(r)
        for at, length in ((0, .58), (.8, .5), (-.8, .5), (1.6, .36), (-1.6, .36)):
            lobe = np.exp(-((a - at) / .42) ** 2)
            reach = np.maximum(reach, .2 + (length - .2) * lobe)
            ribs = np.maximum(ribs, np.exp(-((a - at) * r / .012) ** 2))
        g = .8 + .16 * r - .1 * smooth(.75, 1, r / reach) + .13 * ribs + .045 * noise(u, v, 11)
        return g, np.clip((reach - r) * sharp * 2 + .5, 0, 1)
    if kind == "compound":
        x, y = u * .3, v
        alpha = np.clip((.012 - np.abs(x)) * sharp * 3 + .5, 0, 1) * (y < .8)
        g = np.full_like(u, .7)
        leaflets = [(side * .12, at, side * .75, .13, .055) for at in (.2, .43, .65) for side in (-1, 1)]
        for cx, cy, tilt, major, minor in leaflets + [(0, .87, 0, .12, .07)]:
            dx, dy = x - cx, y - cy - .04
            along = dx * np.sin(tilt) + dy * np.cos(tilt)
            across = dx * np.cos(tilt) - dy * np.sin(tilt)
            t = np.clip((along / major + 1) / 2, 0, 1)
            width = minor * np.sin(np.pi * t ** .8) ** .7
            inside = np.clip((width - np.abs(across)) * sharp * 3 + .5, 0, 1) * (np.abs(along) < major)
            shade = .8 + .16 * t + .12 * np.exp(-(across / .006) ** 2) - .1 * np.abs(across) / minor
            g = np.where(inside > alpha, shade, g)
            alpha = np.maximum(alpha, inside)
        return g + .04 * noise(u, v, 13), alpha
    raise KeyError(kind)


def leaflet(x, y, base, tilt, length, width, sharp):
    dx, dy = x - base[0], y - base[1]
    along = dx * np.sin(tilt) + dy * np.cos(tilt)
    side = dx * np.cos(tilt) - dy * np.sin(tilt)
    t = along / length
    span = width * np.sin(np.pi * np.clip(t, 0, 1) ** .8) ** .65
    inside = np.clip((span - np.abs(side)) * sharp + .5, 0, 1) * (t > 0) * (t < 1)
    shade = .86 + .12 * t + .12 * np.exp(-(side / (width * .09)) ** 2) - .1 * np.abs(side) / width
    vein = np.abs(((t - .9 * np.abs(side) / length) * 6) % 1 - .5)
    return inside, shade + .04 * smooth(.42, .5, vein)


def spray(kind, w, h):
    u, v = grid(w, h)
    x, y = u * .375, v
    sharp = w * 1.2
    alpha = np.clip((.008 * (1.4 - v) - np.abs(x - .01 * np.sin(v * 6))) * sharp * 2 + .5, 0, 1) * (v < .7)
    g = np.full_like(u, .62)
    leaves = [((0, .05 + .17 * k), (-1) ** k * (.95 - .08 * k), .2 + .03 * k, .085 + .008 * k) for k in range(4)]
    for base, tilt, length, width in leaves + [((0, .66), 0, .33, .12)]:
        inside, shade = leaflet(x, y, base, tilt, length, width, sharp)
        g = np.where(inside > alpha, shade, g)
        alpha = np.maximum(alpha, inside)
    return g + .04 * noise(u, v, 59), alpha


def frond(kind, w, h):
    u, v = grid(w, h)
    sharp = w / 2.4
    rachis = .022 * (1 - .7 * v)
    alpha = np.clip((rachis - np.abs(u)) * sharp * 2 + .5, 0, 1) * (v < .985)
    g = np.full_like(u, .62)
    pairs, rake = (20, .5) if kind == "fern" else (26, .75)
    span = np.sin(np.pi * np.clip(v * .92 + .08, 0, 1)) ** (.7 if kind == "fern" else .45)
    t = np.abs(u) / np.maximum(span * .97, 1e-3)
    along = v - rake * np.abs(u) / pairs * 3
    k = along * pairs
    phase = k % 1
    if kind == "fern":
        lobes = 1 - .22 * np.abs(np.sin(t * np.pi * 7))
        width = .36 * np.sin(np.pi * np.clip(1 - t, 0, 1) ** .55) * lobes
    else:
        width = .28 * (1 - t ** 2)
    leaflet = np.clip((width - np.abs(phase - .5)) * sharp * pairs / 9 + .5, 0, 1)
    leaflet *= (t < 1) * (k > 1.2) * (np.abs(u) > rachis * .5)
    shade = .84 + .16 * t * (1 - t) * 2 + .08 * v - .1 * np.abs(phase - .5) / .4
    shade += .1 * np.exp(-((phase - .5) / .05) ** 2)
    g = np.where(leaflet > alpha, shade + .04 * noise(u, v, 17 if kind == "fern" else 19, 2), g)
    return g, np.maximum(alpha, leaflet)


def strap(kind, w, h):
    u, v = grid(w, h)
    sharp = w / 2.2
    if kind == "grass":
        width = .92 * (1 - v ** 2.5) ** .9
        g = .74 + .2 * v + .12 * np.exp(-(u / .1) ** 2) + .05 * np.sin(u * 14) + .03 * noise(u, v, 23)
    elif kind == "strap":
        width = .94 * np.clip((1 - v) / .16, 0, 1) ** .55
        g = .78 + .14 * v + .05 * np.cos(u * 15) + .1 * np.exp(-(u / .07) ** 2)
        g += .09 * smooth(.78, .9, np.abs(u)) + .03 * noise(u, v, 29)
    elif kind == "plume":
        width = .85 * np.sin(np.pi * np.clip(v, 0, 1) ** .7) ** .8
        hair = (np.sin((u * 3 + v * 2.5) * 40) * np.sin((u * -3 + v * 2.2) * 37) > -.2)
        g = .8 + .2 * v + .06 * noise(u, v, 31, 3)
        core = np.clip((.05 - np.abs(u)) * sharp + .5, 0, 1)
        return g, np.maximum(edge(width, u, sharp) * hair * (.4 + .6 * (np.abs(u) < width * .8)), core)
    else:
        alpha = np.clip((.06 - np.abs(u)) * sharp + .5, 0, 1)
        k = (v - .45 * np.abs(u)) * 34 % 1
        needle = np.clip((.18 - np.abs(k - .5)) * 30, 0, 1) * (np.abs(u) < .9 * (1 - v ** 3)) * (v > .03)
        g = .76 + .2 * v + .08 * (1 - np.abs(u)) + .03 * noise(u, v, 37)
        return g, np.maximum(alpha, needle)
    return g, edge(width, u, sharp)


def bloom(kind, w, h):
    u, v = grid(w, h)
    sharp = w / 2.2
    if kind == "petal":
        width = np.sin(np.pi * np.clip(v, 0, 1) ** .55) ** .5 * (1 - .12 * np.exp(-(u / .12) ** 2) * (v > .9))
        width = width * (.35 + .65 * smooth(0, .45, v))
        g = .7 + .3 * smooth(0, .5, v) + .04 * np.cos(np.arctan2(u, v + .2) * 26)
        return g + .03 * noise(u, v, 41), edge(width, u, sharp) * (v < .99)
    if kind == "tepal":
        width = np.sin(np.pi * np.clip(v, 0, 1) ** .75) ** .8 * .95
        g = .72 + .28 * smooth(0, .55, v) + .06 * np.exp(-(u / .05) ** 2) + .03 * np.cos(u * 30)
        return g + .03 * noise(u, v, 43), edge(width, u, sharp)
    if kind == "ray":
        width = .8 * np.clip(1 - ((v - .55) / .45) ** 6, 0, 1) ** .4 * (1 - .25 * (np.abs(u) < .14) * (v > .93))
        g = .78 + .22 * smooth(0, .4, v) + .05 * np.cos(u * 18)
        return g + .03 * noise(u, v, 47), edge(width, u, sharp)
    x, y = u, v * 2 - 1
    r = np.hypot(x, y)
    a = np.arctan2(y, x)
    if kind in {"floret", "blossom"}:
        n = 4 if kind == "floret" else 5
        reach = .62 + .34 * np.abs(np.cos(a * n / 2)) ** .6
        g = .66 + .34 * smooth(0, .6, r) + .05 * np.cos(a * n * 5)
        g -= .1 * np.exp(-(r / .12) ** 2)
        return g, np.clip((reach - r) * sharp + .5, 0, 1)
    if kind == "spines":
        streak = np.exp(-((a * 8 / np.pi) % 2 - 1) ** 2 * 60) * (r < .95) * (r > .1)
        streak = np.maximum(streak, np.exp(-(((a + .2) * 5 / np.pi) % 2 - 1) ** 2 * 80) * (r < .6))
        wool = np.clip((.22 + .04 * np.sin(a * 9) - r) * sharp + .5, 0, 1)
        return .82 + .18 * (1 - r), np.clip(np.maximum(streak * 1.6, wool), 0, 1)
    reach = .85 * np.sqrt(np.clip(1 - y ** 2, 0, 1)) * (1 - .25 * y)
    return .7 + .3 * (y + 1) / 2 + .04 * np.cos(a * 12), np.clip((reach - np.abs(x)) * sharp + .5, 0, 1)


def surface(kind, w, h):
    u, v = grid(w, h)
    if kind == "solid":
        return np.ones_like(u), np.ones_like(u)
    fissure = np.abs(np.sin(u * 7 + .6 * noise(u, v, 51, .5) * 3 + v * 1.5))
    g = .7 + .3 * smooth(.05, .5, fissure) + .06 * noise(u, v * 3, 53, 2)
    g -= .08 * smooth(.6, 1, np.abs(np.sin(v * 21 + u)))
    return g, np.ones_like(u)


PAINTERS = {
    **dict.fromkeys(("oval", "serrate", "lance", "heart", "round", "lobed", "compound", "paddle"), blade),
    **dict.fromkeys(("fern", "palm"), frond),
    **dict.fromkeys(("grass", "strap", "plume", "needle"), strap),
    **dict.fromkeys(("petal", "tepal", "ray", "floret", "blossom", "spines", "bud"), bloom),
    **dict.fromkeys(("bark", "solid"), surface),
    "spray": spray,
}


def paint():
    value = np.zeros((SIZE, SIZE))
    alpha = np.zeros((SIZE, SIZE))
    for name, (x, y, w, h) in CELLS.items():
        g, a = PAINTERS[name](name, w - 2 * PAD, h - 2 * PAD)
        if name != "solid":
            for _ in range(3):
                g = np.clip(g * LEVEL / np.clip(g, 0, 1)[a > .5].mean(), 0, 1)
        if name in {"bark", "solid"}:
            value[y:y + h, x:x + w] = np.pad(g, PAD, mode="edge")
            alpha[y:y + h, x:x + w] = 1
        else:
            value[y + PAD:y + h - PAD, x + PAD:x + w - PAD] = g
            alpha[y + PAD:y + h - PAD, x + PAD:x + w - PAD] = np.clip(a, 0, 1)
    value = np.where(alpha > .02, value, .8)
    return np.clip(value, 0, 1), alpha


def write_png(path):
    encode_png(path, *paint())


# Writes a grey-and-alpha image at half the size it was painted, each stored pixel the mean of four.
def encode_png(path, value, alpha):
    half = len(value) // 2

    def shrink(x):
        return x.reshape(half, 2, half, 2).mean(axis=(1, 3))

    cover = shrink(alpha)
    value = np.where(cover > 0, shrink(value * alpha) / np.maximum(cover, 1e-6), .8)
    value = np.round(value * 31) / 31 * 255
    pixels = np.dstack((value, cover * 255)).round().astype(np.int16).reshape(half, half * 2)
    rows = []
    for y, row in enumerate(pixels):
        up = pixels[y - 1] if y else np.zeros_like(row)
        left, corner = np.roll(row, 2), np.roll(up, 2)
        left[:2], corner[:2] = 0, 0
        pa, pb, pc = np.abs(up - corner), np.abs(left - corner), np.abs(left + up - 2 * corner)
        paeth = np.where((pa <= pb) & (pa <= pc), left, np.where(pb <= pc, up, corner))
        options = [(row - left) % 256, (row - up) % 256, (row - paeth) % 256]
        kind = min(range(3), key=lambda k: np.minimum(options[k], 256 - options[k]).sum())
        rows.append(bytes((1, 2, 4)[kind:kind + 1]) + options[kind].astype(np.uint8).tobytes())
    rows = b"".join(rows)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff)

    header = struct.pack(">IIBBBBB", half, half, 8, 4, 0, 0, 0)
    with open(path, "wb") as out:
        out.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))


def uv(name, s, t):
    x, y, w, h = CELLS[name]
    pad = PAD / SIZE
    return (x / SIZE + pad + (w / SIZE - 2 * pad) * s, 1 - (y + h) / SIZE + pad + (h / SIZE - 2 * pad) * t)
