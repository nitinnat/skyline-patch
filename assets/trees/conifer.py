import random

from kit import Tree, Vector, cos, export, sin, tau

# Three conifers: a full spruce, a short one with a crooked top and a tall slim one with a gap in its boughs.
VARIANTS = {
    1: dict(top=3.7, lean=(.05, .03), girth=.17, tiers=7, reach=1.0, clear=.9),
    2: dict(top=3.0, lean=(.2, -.12), girth=.19, tiers=5, reach=1.1, clear=.8, crook=.22),
    3: dict(top=4.4, lean=(-.08, .1), girth=.16, tiers=8, reach=.84, clear=1.05, gap=3),
}


# A whorl of drooping boughs: a ring close to the trunk, a shoulder farther out and a little lower, and an edge of
# tips with notches between them, each bough its own length so the outline is uneven. With a shoulder it is also
# closed underneath by a dark ring hanging below the trunk end of the boughs, so each tier is a thick skirt.
def whorl(tree, rand, centre, radius, droop, boughs, tone, shoulder, missing=None):
    points, normals, tones, faces = [], [], [], []
    turn = rand.random() * tau
    lengths = [rand.uniform(.8, 1.14) * (.55 if k == missing else 1) for k in range(boughs)]
    for k in range(boughs):
        angle = turn + tau * k / boughs
        out = Vector((cos(angle), sin(angle), 0))
        points.append(centre + out * radius * .16 + Vector((0, 0, droop * .1)))
        normals.append((out * .35 + Vector((0, 0, 1))).normalized())
        tones.append(tone - .2)
    rings = [boughs]
    if shoulder:
        for k in range(boughs):
            angle = turn + tau * (k + .5) / boughs
            out = Vector((cos(angle), sin(angle), 0))
            points.append(centre + out * radius * .62 * (lengths[k] + lengths[(k + 1) % boughs]) / 2 - Vector((0, 0, droop * .3)))
            normals.append((out * .6 + Vector((0, 0, 1))).normalized())
            tones.append(tone - .04)
        rings.append(boughs)
    for k in range(boughs * 2):
        angle = turn + tau * k / (boughs * 2)
        out = Vector((cos(angle), sin(angle), 0))
        tip = k % 2 == 0
        length = lengths[k // 2] if tip else .66 * (lengths[k // 2] + lengths[(k // 2 + 1) % boughs]) / 2
        points.append(centre + out * radius * length - Vector((0, 0, droop * (.92 if tip else .66) * length)))
        normals.append((out * .8 + Vector((0, 0, .7))).normalized())
        tones.append(tone + (.3 if tip else -.1))
    edge = sum(rings)
    if shoulder:
        under = len(points)
        for k in range(boughs):
            angle = turn + tau * k / boughs
            out = Vector((cos(angle), sin(angle), 0))
            points.append(centre + out * radius * .3 - Vector((0, 0, droop * .62)))
            normals.append((out * .5 - Vector((0, 0, 1))).normalized())
            tones.append(tone - .34)
        for k in range(boughs):
            a, b = under + k, under + (k + 1) % boughs
            faces += [(a, edge + 2 * k + 1, edge + 2 * k), (a, b, edge + 2 * k + 1), (b, edge + (2 * k + 2) % (2 * boughs), edge + 2 * k + 1)]
        for k in range(boughs):
            a, b, s, before = k, (k + 1) % boughs, boughs + k, boughs + (k - 1) % boughs
            faces += [(a, s, b), (a, before, s)]
            faces += [(s, edge + 2 * k + 1, edge + (2 * k + 2) % (2 * boughs)), (before, edge + 2 * k, s),
                      (s, edge + 2 * k, edge + 2 * k + 1), (before, edge + (2 * k - 1) % (2 * boughs), edge + 2 * k)]
    else:
        for k in range(boughs):
            a, b = k, (k + 1) % boughs
            faces += [(a, edge + 2 * k, edge + 2 * k + 1), (a, edge + 2 * k + 1, b), (b, edge + 2 * k + 1, edge + (2 * k + 2) % (2 * boughs))]
    tree.sheet(points, faces, normals, tones)


def conifer(variant, light, far=False):
    spec = VARIANTS[variant]
    rand = random.Random(variant * 7)
    tree = Tree(variant * 50 + light, far)
    top, tiers = spec["top"], spec["tiers"]
    crook = spec.get("crook", 0)

    def spine(share):
        bend = crook * max(0, share - .6) ** 2 * 6
        return Vector((spec["lean"][0] * share + bend, spec["lean"][1] * share - bend * .5, top * share))

    steps = 3 if light else 6
    path = [spine(.97 * k / steps) - Vector((0, 0, .06 if k == 0 else 0)) for k in range(steps + 1)]
    radii = [spec["girth"] * (1 - .96 * k / steps) ** .8 for k in range(steps)] + [0]
    tree.limb(path, radii, sides=4 if light else 6, flare=.2)
    low = spec["clear"] / top
    count = tiers - 1 if light else tiers
    gap = (.9 - low) * top / (count - 1)
    for k in range(count):
        fall = 1 - k / (count - 1)
        share = low + (.9 - low) * k / (count - 1)
        radius = spec["reach"] * (.2 + 1.0 * fall ** .8) * rand.uniform(.93, 1.07)
        boughs = (6 if light else 8) if fall > .3 else (5 if light else 6)
        missing = rand.randrange(boughs) if k == spec.get("gap") or rand.random() < .3 else None
        droop = max(gap * 1.2, radius * .58)
        whorl(tree, rand, spine(share) + Vector((0, 0, droop * .42)), radius, droop, boughs,
              .16 * (1 - fall) + rand.uniform(-.06, .06), not light, missing)
    return tree


def trees():
    for variant in VARIANTS:
        yield f"{variant}-evergreen", conifer(variant, False)
        yield f"{variant}-evergreen-light", conifer(variant, True)
        yield f"{variant}-evergreen-far", conifer(variant, False, True)


export("conifer", trees())
