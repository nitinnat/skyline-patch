import random

from kit import Tree, Vector, export, heading_at, linear, rgb
from kit_wood import coarse, grow

# Two old fruit trees, short and leaning under a broad low crown.
VARIANTS = {
    1: dict(top=2.25, lean=(.42, .16), girth=.25, limbs=5, spread=1.18, first=.34, last=.7, lift=(.12, .7), twigs=3),
    2: dict(top=2.05, lean=(-.3, .34), girth=.27, limbs=4, spread=1.3, first=.3, last=.66, lift=(.08, .6), twigs=3),
}
BLOSSOM = [linear(rgb(c)) for c in ("fbeef2", "f6cfdc", "f2b6cb")]
FRUIT = [linear(rgb(c)) for c in ("c4412e", "d2572f", "b5322a")]
LOOKS = ("leaf", "blossom", "fruit", "bare")


def fruit_tree(variant, look, light, far=False):
    wood = grow(variant + 20, **VARIANTS[variant])
    tree = Tree(variant * 300 + light, far)
    bare = look == "bare"
    tree.limb(*(coarse(*wood["trunk"]) if light else wood["trunk"]), sides=4 if light else 7, flare=.25)
    for path, radii in wood["limbs"]:
        tree.limb([path[0], path[-1]], [radii[0], 0], sides=3) if light else tree.limb(path, radii, sides=5 if bare else 4)
    if bare or look == "blossom" and not light:
        for path, radii in wood["seconds"]:
            tree.limb([path[0], path[-1]], [radii[0], 0], sides=3) if light else tree.limb(path, radii, sides=3)
    if bare:
        for path, radii in [] if light else wood["twigs"]:
            tree.limb(path, radii, sides=3)
        return tree
    tree.random = random.Random(variant * 77)
    size = .62 if look == "blossom" else .78
    ends = [wood["trunk"][0][-1] - Vector((0, 0, .3))] + [path[-1] + heading_at(path, .9) * .08 for path, _ in wood["limbs"]]
    ends += [path[-1] for path, _ in wood["seconds"][::2]]
    for k, end in enumerate(ends):
        small = k > len(wood["limbs"])
        billow, tone = size * (.62 if small else tree.random.uniform(.92, 1.1)), tree.random.uniform(-.07, .07)
        if light:
            tree.puff(end, billow * (.8 if small else 1), 0 if small else 1, tone, lump=.14)
        else:
            tree.cloud(end, billow, (1 if look == "blossom" else 2) if small else 3, 1, tone, core=not small)
    if light:
        return tree
    # Blossom and fruit sit out on the crown's lobes, towards the light.
    lobes = list(tree.lobes)
    count = 26 if look == "blossom" else 18 if look == "fruit" else 0
    for k in range(count):
        centre, radii = lobes[(k * 7) % len(lobes)]
        low, high = (-.35, .6) if look == "fruit" else (.05, 1)
        out = Vector((tree.random.uniform(-1, 1), tree.random.uniform(-1, 1), tree.random.uniform(low, high))).normalized()
        at = centre + Vector((out.x * radii.x, out.y * radii.y, out.z * radii.z)) * 1.1
        if look == "blossom":
            tree.bead(at, tree.random.uniform(.12, .18), tree.random.choice(BLOSSOM))
        else:
            tree.bead(at - Vector((0, 0, .04)), .1, tree.random.choice(FRUIT), flat=False)
    return tree


export("fruit_tree", [(f"{variant}-{look}{'-light' if light else ''}", fruit_tree(variant, look, light))
                      for variant in VARIANTS for look in LOOKS for light in (False, True)]
       + [(f"{variant}-{look}-far", fruit_tree(variant, look, False, True)) for variant in VARIANTS for look in LOOKS if look != "bare"])
