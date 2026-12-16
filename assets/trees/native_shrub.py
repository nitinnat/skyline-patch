import random

from kit import UP, Tree, Vector, cos, export, linear, rgb, sin, tau
from kit_wood import clump_cards, clumps, colonise, crown_of, runs, tips, wood

# The native shrubs and small trees of a woodland edge, a form for each shape and colouring that several natives
# share, each grown from one stem or several. Every form is drawn in four looks: in leaf; in flower; hung with its
# fruit; and bare. The game tints the leaves, green through the summer and in each native's own colour in autumn.
#   1 serviceberry: a small tree of a few stems, white flower sprays and dark blue berries;
#   2 dogwood: a small tree with a low spreading crown, broad white flowers and clusters of red berries;
#   3 redbud: a small tree forked low, flowering pink on its bare twigs before the leaves, then hung with brown pods;
#   4 elder: a broad rounded shrub of many stems, flat cream flower heads and drooping clusters of dark berries;
#   5 beautyberry: a loose arching shrub, small pink flowers and tight clusters of violet berries along the stems;
#   6 sumac: a low spreading shrub, small yellow flowers and red fruit clusters held at the tips.
# Each stem is (seed, crown centre and radii, crown floor, trunk height, lean, girth, rise).
FORMS = {
    1: dict(leaf="apple", size=.42, stems=[
        (11, ((.15, .1, 2.0), (.8, .75, .85)), 1.1, .9, (.22, .1), .09, .1),
        (12, ((-.3, -.1, 1.7), (.6, .6, .7)), .9, .7, (-.3, -.08), .07, .1),
        (13, ((.0, -.35, 1.55), (.55, .5, .65)), .9, .6, (0, -.28), .06, .1)],
        bloom=("blossom", ("fbf8f0", "f4efe4", "fffdf8"), .5), fruit=(("2e2a4a", "3a2c52", "52304e"), .055, 1)),
    2: dict(leaf="apple", size=.5, stems=[
        (21, ((.1, .05, 1.85), (1.15, 1.05, .6)), 1.25, .95, (.12, .06), .11, -.02)],
        bloom=("blossom", ("fbf6ea", "f6efdc", "fffaf0"), .62), fruit=(("c2272d", "d23b2a", "a81f26"), .06, 3)),
    3: dict(leaf="redbud", size=.62, stems=[
        (31, ((.3, -.1, 1.75), (1.0, .9, .7)), 1.0, .55, (.3, -.15), .1, .02),
        (32, ((-.35, .15, 1.6), (.7, .75, .6)), .95, .5, (-.25, .1), .07, .02)],
        bloom=("blossom", ("c8457e", "d65a8e", "b93a74"), .48), fruit=(("7a4a2a", "8e5a32", "6a3e24"), .05, 2), early=True),
    4: dict(leaf="oak", size=.4, stems=[
        (41 + k, ((cos(k * 2.2) * .35, sin(k * 2.2) * .35, 1.05), (.6, .6, .55)), .45, .25, (cos(k * 2.2) * .3, sin(k * 2.2) * .3), .045, .2)
        for k in range(4)],
        bloom=("blossom", ("f2ead0", "eee4c4", "f6f0dc"), .44), fruit=(("2a1f33", "37243f", "1f1a2b"), .045, 3)),
    5: dict(leaf="apple", size=.36, stems=[
        (51 + k, ((cos(k * 2.4) * .3, sin(k * 2.4) * .3, .85), (.55, .55, .45)), .35, .2, (cos(k * 2.4) * .4, sin(k * 2.4) * .4), .035, -.08)
        for k in range(4)],
        bloom=("blossom", ("e4a6c8", "dc96bd", "eab6d2"), .3), fruit=(("8a3fb0", "9b4cc0", "7a32a0"), .04, 4)),
    6: dict(leaf="oak", size=.34, stems=[
        (61 + k, ((cos(k * 2.1) * .45, sin(k * 2.1) * .45, .7), (.6, .6, .38)), .3, .15, (cos(k * 2.1) * .45, sin(k * 2.1) * .45), .035, .05)
        for k in range(3)],
        bloom=("blossom", ("e8cf52", "dcc246", "f0da6a"), .26), fruit=(("c0302a", "d0432e", "b02a2a"), .04, 3)),
}
LOOKS = ("leaf", "bloom", "fruit", "bare")
TWIGS = linear(rgb("6f5c4c"))


def skeletons(form):
    for seed, crown, floor, base, lean, girth, rise in FORMS[form]["stems"]:
        nodes, parents, children, radii = colonise(seed, crown, floor, base, lean, girth, count=90, step=.14, reach=.8,
                                                   kill=.24, rise=rise)
        yield nodes, parents, children, radii


def shrub(form, look, light):
    spec = FORMS[form]
    tree = Tree(form * 100 + light)
    buds = []
    for nodes, parents, children, radii in skeletons(form):
        wood(tree, runs(nodes, children, radii), light, .03 if light else .016)
        buds += tips(nodes, parents, children)
    bare = look == "bare" or (look == "bloom" and spec.get("early"))
    if bare:
        for at, way in buds[::3 if light else 2]:
            axis = (way + UP).normalized()
            tree.card(at - axis * .2, axis, axis.orthogonal(), .4, .4, "twigs", colour=TWIGS)
    else:
        # The leaves have their own seed, so every look of a form grows its sprays the same way.
        tree.random = random.Random(form * 1000)
        for centre, reach in clumps(buds, 3 if light else 5, crown_of(buds)):
            tree.puff(centre, reach * (.8 if light else .86), 0 if light else 1, tree.random.uniform(-.05, .05))
            clump_cards(tree, centre, reach * (.92 if light else 1), spec["leaf"], spec["size"] * (1.2 if light else 1),
                        1.4 * (2 if light else 1), 1, lambda: (1, 1, 1))
    # Flowers and fruit sit out at the tips of the sprays, towards the light.
    tree.random = random.Random(form * 7 + LOOKS.index(look))
    if look == "bloom":
        cell, colours, size = spec["bloom"]
        for at, way in buds[::3] if light else buds:
            axis = (way + UP * .6).normalized()
            tree.card(at - axis * size * .4, axis, (UP + axis).cross(axis.orthogonal()).normalized(), size, size, cell,
                      colour=linear(rgb(tree.random.choice(colours))))
    elif look == "fruit":
        colours, radius, cluster = spec["fruit"]
        for k, (at, way) in enumerate(buds[::4] if light else buds[::2 if cluster < 3 else 3]):
            for b in range(cluster if not light else 1):
                a = tau * b / cluster + k
                drop = Vector((cos(a) * radius * 1.6, sin(a) * radius * 1.6, -radius * (1.2 + b % 2)))
                tree.bead(at + way * .04 + drop, radius, linear(rgb(tree.random.choice(colours))), flat=False)
    return tree


export("native_shrub", [(f"{form}-{look}{'-light' if light else ''}", shrub(form, look, light))
                        for form in FORMS for look in LOOKS for light in (False, True)])
