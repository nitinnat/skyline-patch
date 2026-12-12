import random

from kit import Tree, Vector, export, heading_at
from kit_wood import coarse, grow

# Three broadleaves: a round one, a tall one and a low one that leans and spreads.
VARIANTS = {
    1: dict(top=3.3, lean=(.14, .06), girth=.21, limbs=5, spread=.98, puff=.74),
    2: dict(top=4.05, lean=(-.1, .12), girth=.19, limbs=6, spread=.74, puff=.62, first=.4, last=.86, lift=(.45, 1.05)),
    3: dict(top=2.85, lean=(.38, -.22), girth=.23, limbs=4, spread=1.22, puff=.8, first=.34, last=.74, lift=(.2, .8)),
}
# How full each look's crown is: the size of its billows, the share of their lobes it keeps, and whether the side
# branches show through.
LOOKS = {
    "summer": dict(size=1, keep=1, seconds=False),
    "spring": dict(size=.9, keep=1, seconds=False),
    "autumn": dict(size=.92, keep=.8, seconds=True),
}
AUTUMN_HUES = [(1.1, 1.02, .8), (1.04, .84, .78), (1, 1, 1), (1.12, .96, .7)]


def wood_of(tree, wood, light, seconds, twigs):
    trunk = coarse(*wood["trunk"]) if light else wood["trunk"]
    tree.limb(*trunk, sides=4 if light else 5 if twigs else 6, flare=.22)
    for path, radii in wood["limbs"]:
        if light:
            tree.limb([path[0], path[-1]], [radii[0], 0], sides=3)
        else:
            tree.limb(path, radii, sides=4)
    if seconds:
        for path, radii in wood["seconds"]:
            tree.limb([path[0], path[-1]], [radii[0], 0], sides=3) if light else tree.limb(path, radii, sides=3)
    if twigs:
        for path, radii in wood["twigs"]:
            tree.limb(path, radii, sides=3)


def bare(variant, light, far=False):
    spec = VARIANTS[variant]
    wood = grow(variant, **{k: v for k, v in spec.items() if k != "puff"})
    tree = Tree(variant * 100 + light, far)
    wood_of(tree, wood, light, True, True)
    return tree


def leafy(variant, look, light, far=False):
    spec, crown = VARIANTS[variant], LOOKS[look]
    wood = grow(variant, **{k: v for k, v in spec.items() if k != "puff"})
    tree = Tree(variant * 100 + light, far)
    wood_of(tree, wood, light, crown["seconds"] and not light, False)
    # The crown has its own seed, so every look of a variant billows the same way.
    tree.random = random.Random(variant * 1000 + list(LOOKS).index(look))
    radius = spec["puff"] * crown["size"]
    spread = .12 if look == "autumn" else .07
    hue = (lambda: tree.random.choice(AUTUMN_HUES)) if look == "autumn" else (lambda: (1, 1, 1))
    lobes = round(3 * crown["keep"])
    trunk = wood["trunk"][0]
    ends = [trunk[-1] - Vector((0, 0, radius * .6))] + [path[-1] + heading_at(path, .9) * radius * .1 for path, _ in wood["limbs"]]
    for k, end in enumerate(ends):
        size = radius * (1.08 if k == 0 else tree.random.uniform(.9, 1.1))
        tone = tree.random.uniform(-spread, spread)
        if light:
            tree.puff(end, size * .9, 1, tone, hue(), lump=.14)
            if k < 9 - len(ends):
                tree.puff(end + Vector((size * .45 * (k - 1), size * .3, size * .5)), size * .55, 0, tone + .05, hue(), lump=.14)
        else:
            tree.cloud(end, size * 1.12, lobes, 1, tone, hue(), spread)
    return tree


def trees():
    for variant in VARIANTS:
        for light in (False, True):
            suffix = "-light" if light else ""
            for look in LOOKS:
                yield f"{variant}-{look}{suffix}", leafy(variant, look, light)
            yield f"{variant}-bare{suffix}", bare(variant, light)
        for look in LOOKS:
            yield f"{variant}-{look}-far", leafy(variant, look, False, True)
        yield f"{variant}-bare-far", bare(variant, False, True)


export("broadleaf", trees())
