import random

from kit import UP, Tree, export, linear, rgb
from kit_wood import clump_cards, clumps, colonise, crown_of, runs, tips, wood

# Three broadleaves of the eastern United States, each grown from its own crown:
# white oak (Quercus alba), a short stout trunk under a broad rounded crown of spreading limbs;
# sugar maple (Acer saccharum), a taller trunk under an upright oval crown;
# eastern redbud (Cercis canadensis), low, leaning and forked near the ground under a wide flat-topped crown.
# Autumn colours: oak russet to brown, maple yellow through orange to red, redbud yellow
# (https://plants.ces.ncsu.edu/plants/quercus-alba/, https://plants.ces.ncsu.edu/plants/acer-saccharum/,
# https://plants.ces.ncsu.edu/plants/cercis-canadensis/).
SPECIES = {
    1: dict(leaf="oak", crown=((.08, .03, 2.4), (1.12, 1.08, 1.05)), floor=1.05, base=1.0, lean=(.14, .06), girth=.24,
            rise=.02, size=.72, autumn=[(1.08, .8, .66), (.96, .74, .62), (1.12, .92, .7)]),
    2: dict(leaf="maple", crown=((-.04, .05, 2.8), (.66, .64, 1.35)), floor=1.25, base=1.2, lean=(-.1, .12), girth=.2,
            rise=.16, size=.72, autumn=[(1.16, .9, .66), (1.12, .74, .66), (1.06, 1.02, .74)]),
    3: dict(leaf="redbud", crown=((.2, -.12, 2.0), (1.1, 1.02, .8)), floor=1.05, base=.55, lean=(.38, -.22), girth=.22,
            rise=0, size=.66, autumn=[(1.1, 1.05, .74), (1.06, .98, .8)]),
}
# How full each look's crown is: the size of its sprays, how many times over they cover each clump, and the share of
# them in leaf.
LOOKS = {
    "summer": dict(size=1, cover=1.5, keep=1),
    "spring": dict(size=.85, cover=1.0, keep=.9),
    "autumn": dict(size=.95, cover=1.4, keep=.8),
}
TWIGS = linear(rgb("6f5c4c"))


def grown(variant):
    spec = SPECIES[variant]
    return colonise(variant, spec["crown"], spec["floor"], spec["base"], spec["lean"], spec["girth"], rise=spec["rise"])


def bare(variant, light):
    nodes, parents, children, radii = grown(variant)
    tree = Tree(variant * 100 + light)
    wood(tree, runs(nodes, children, radii), light, least=.045 if light else .032)
    rand = random.Random(variant)
    for at, way in tips(nodes, parents, children)[::4 if light else 3]:
        axis = (way + UP).normalized()
        tree.card(at - axis * .4, axis, axis.orthogonal(), .7, .7, "twigs", colour=TWIGS)
    return tree


def leafy(variant, look, light):
    spec, crown = SPECIES[variant], LOOKS[look]
    nodes, parents, children, radii = grown(variant)
    tree = Tree(variant * 100 + light)
    wood(tree, runs(nodes, children, radii), light, least=.08 if light else .035)
    # The leaves have their own seed, so every look of a variant grows its sprays the same way.
    tree.random = random.Random(variant * 1000 + list(LOOKS).index(look))
    buds = tips(nodes, parents, children)
    hue = (lambda: tree.random.choice(spec["autumn"])) if look == "autumn" else (lambda: (1, 1, 1))
    size = spec["size"] * crown["size"] * (1.15 if light else 1)
    for centre, reach in clumps(buds, 4 if light else 6, crown_of(buds)):
        tree.puff(centre, reach * (.8 if light else .88), 0 if light else 1, tree.random.uniform(-.05, .05))
        clump_cards(tree, centre, reach * (.92 if light else 1), spec["leaf"], size, crown["cover"] * (2 if light else 1), crown["keep"], hue)
    return tree


def trees():
    for variant in SPECIES:
        for light in (False, True):
            suffix = "-light" if light else ""
            for look in LOOKS:
                yield f"{variant}-{look}{suffix}", leafy(variant, look, light)
            yield f"{variant}-bare{suffix}", bare(variant, light)


export("broadleaf", trees())
