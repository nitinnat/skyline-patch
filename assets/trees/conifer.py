import random

from kit import UP, Tree, Vector, cos, export, sin, tau

# Three conifers of the eastern United States:
# eastern white pine (Pinus strobus), tiers of level limbs with soft five-needled tufts at their ends in an open,
# uneven crown; eastern red cedar (Juniperus virginiana), a dense narrow cone of scale-leaved sprays, crooked near the
# top; balsam fir (Abies balsamea), a slim spire of flat sprays on short level boughs
# (https://plants.ces.ncsu.edu/plants/pinus-strobus/, https://plants.ces.ncsu.edu/plants/juniperus-virginiana/,
# https://plants.ces.ncsu.edu/plants/abies-balsamea/).
SPECIES = {
    1: dict(needle="pine", top=3.7, lean=(.05, .03), girth=.17, tiers=7, reach=.74, clear=.9, boughs=5, core=0),
    2: dict(needle="cedar", top=3.0, lean=(.2, -.12), girth=.19, tiers=9, reach=.74, clear=.3, boughs=7, core=.8, crook=.22),
    3: dict(needle="fir", top=4.4, lean=(-.08, .1), girth=.16, tiers=10, reach=.62, clear=.95, boughs=6, core=.6),
}


def conifer(variant, light):
    spec = SPECIES[variant]
    rand = random.Random(variant * 7)
    tree = Tree(variant * 50 + light)
    top, crook = spec["top"], spec.get("crook", 0)

    def spine(share):
        bend = crook * max(0, share - .6) ** 2 * 6
        return Vector((spec["lean"][0] * share + bend, spec["lean"][1] * share - bend * .5, top * share))

    steps = 3 if light else 6
    path = [spine(.97 * k / steps) - Vector((0, 0, .06 if k == 0 else 0)) for k in range(steps + 1)]
    radii = [spec["girth"] * (1 - .96 * k / steps) ** .8 for k in range(steps)] + [0]
    tree.limb(path, radii, sides=4 if light else 7, flare=.3, roots=0 if light else 3)
    low = spec["clear"] / top
    reach = lambda share: spec["reach"] * (.12 + 1.0 * ((.97 - share) / (.97 - low)) ** .85)
    if spec["core"]:
        rings = 3 if light else 5
        shares = [low + (.95 - low) * k / rings for k in range(rings + 1)]
        tree.spire([spine(s) for s in shares], [reach(s) * spec["core"] for s in shares[:-1]] + [0], 5 if light else 8)
    tiers = spec["tiers"] - (2 if light else 0)
    size = {"pine": .62, "cedar": .5, "fir": .5}[spec["needle"]] * (1.5 if light else 1)
    for k in range(tiers):
        share = low + (.93 - low) * k / (tiers - 1)
        boughs = max(3, spec["boughs"] - (2 if light else 0) - (k * 2 // tiers))
        turn = rand.random() * tau
        for b in range(boughs):
            if spec["needle"] == "pine" and rand.random() < .18:
                continue
            angle = turn + tau * (b + rand.uniform(-.2, .2)) / boughs
            out = Vector((cos(angle), sin(angle), 0))
            length = reach(share) * rand.uniform(.8, 1.12)
            foot = spine(share)
            end = foot + out * length + UP * length * (.12 if spec["needle"] == "pine" else -.05)
            if spec["needle"] == "pine" and not light:
                tree.limb([foot, foot.lerp(end, .5) + UP * .04, end], [.035, .02, 0], sides=3)
            axis = (out + UP * (.35 if spec["needle"] == "pine" else .15)).normalized()
            face = (UP - axis * axis.z).normalized()
            sprays = 1 if light else 2 if spec["needle"] == "pine" else 3
            for n in range(sprays):
                at = foot.lerp(end, .45 + .5 * (n + 1) / sprays) - axis * size * .5
                lean = (axis + out.cross(UP) * rand.uniform(-.35, .35)).normalized()
                tree.card(at, lean, face, size * rand.uniform(.85, 1.1), size * rand.uniform(.85, 1.05), spec["needle"],
                          .12 * share + rand.uniform(-.06, .06))
    peak = spine(.97)
    for n in range(1 if light else 2):
        face = Vector((cos(n * 1.6), sin(n * 1.6), 0))
        tree.card(peak - UP * size * .9, UP, face, size * 1.1, size * .8, spec["needle"], .18)
    return tree


def trees():
    for variant in SPECIES:
        yield f"{variant}-evergreen", conifer(variant, False)
        yield f"{variant}-evergreen-light", conifer(variant, True)


export("conifer", trees())
