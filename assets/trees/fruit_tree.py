import random

from kit import UP, Tree, Vector, export, linear, rgb
from kit_wood import clump_cards, clumps, colonise, crown_of, runs, tips, wood

# Two old apple trees (Malus domestica), short and leaning under a broad low crown: white-pink blossom with the first
# leaves in spring, red fruit from late summer into autumn, bare in winter
# (https://extension.umn.edu/fruit/growing-apples).
SPECIES = {
    1: dict(crown=((.28, .1, 1.62), (1.0, .95, .68)), floor=.95, base=.8, lean=(.42, .16), girth=.25, rise=-.04),
    2: dict(crown=((-.2, .22, 1.5), (1.0, .96, .64)), floor=.85, base=.7, lean=(-.3, .34), girth=.27, rise=-.06),
}
BLOSSOM = [linear(rgb(c)) for c in ("fbeef2", "f6cfdc", "f2b6cb")]
FRUIT = [linear(rgb(c)) for c in ("c4412e", "d2572f", "b5322a")]
TWIGS = linear(rgb("6f5c4c"))
LOOKS = ("leaf", "blossom", "fruit", "bare")


def fruit_tree(variant, look, light):
    spec = SPECIES[variant]
    nodes, parents, children, radii = colonise(variant + 20, spec["crown"], spec["floor"], spec["base"], spec["lean"],
                                               spec["girth"], count=200, rise=spec["rise"])
    tree = Tree(variant * 300 + light)
    buds = tips(nodes, parents, children)
    if look == "bare":
        wood(tree, runs(nodes, children, radii), light, .045 if light else .022)
        for at, way in buds[::3 if light else 2]:
            axis = (way + UP).normalized()
            tree.card(at - axis * .3, axis, axis.orthogonal(), .55, .55, "twigs", colour=TWIGS)
        return tree
    wood(tree, runs(nodes, children, radii), light, .08 if light else .03)
    tree.random = random.Random(variant * 77)
    for centre, reach in clumps(buds, 4 if light else 5, crown_of(buds)):
        tree.puff(centre, reach * (.8 if light else .88), 0 if light else 1, tree.random.uniform(-.05, .05))
        clump_cards(tree, centre, reach * (.88 if light else 1), "apple", .6 * (1.3 if light else 1), 1.1 if light else 1.4, .6 if look == "blossom" else 1,
                    lambda: (1, 1, 1))
    # Blossom and fruit sit out on the crown's sprays, towards the light.
    for k, (at, way) in enumerate(buds[::4] if light else buds):
        if look == "blossom":
            axis = (way + UP * .5).normalized()
            tree.card(at - axis * .3, axis, (UP + axis).cross(axis.orthogonal()).normalized(), .45, .45, "blossom",
                      colour=tree.random.choice(BLOSSOM))
        elif look == "fruit" and k % 3 == 0:
            tree.bead(at + way * .06 - Vector((0, 0, .1)), .09, tree.random.choice(FRUIT), flat=False)
    return tree


export("fruit_tree", [(f"{variant}-{look}{'-light' if light else ''}", fruit_tree(variant, look, light))
                      for variant in SPECIES for look in LOOKS for light in (False, True)])
