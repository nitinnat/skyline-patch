from math import tau

from kit import export_models, rgb
from species import BROAD, heading, pepper, solanum

PURPLE = (rgb("240a2e"), rgb("8a52a8"))
CALYX = ((rgb("4a6435"), rgb("8ea263")), .4, -.55, 1.1)
egg = pepper(PURPLE, PURPLE, .064, sides=9, stalk=.3, cap=CALYX, profile=[
    (0, 0), (.06, .26), (.2, .4), (.45, .45), (.7, .41), (.9, .28), (1, 0)])


# Baby brinjal bears its small fruit in clusters, drawn as three to five from each node, splayed round it.
def bunch(s, node, ripe):
    count = s.rng.randint(3, 5)
    turn = s.rng.uniform(0, tau)
    for k in range(count):
        egg(s, node + heading(turn + tau * k / count, -.4) * .032, ripe)


# A brinjal is 30 by 24 in: broad leaves on shoots spread a little wider than the peppers'.
SHAPE = {"lengths": (.12, .4, .16), "angle": 24, "rise": 16}


def build(plant, stage, look):
    solanum(plant, stage, look, seed=41, height={"growing": 1., "blooming": 1.25, "dormant": .88}.get(stage, .3),
            outline=BROAD, leaf_size=.21, leaf_width=.95, dark=rgb("46703c"), light=rgb("a9c688"),
            rib=rgb("8a6f8e"), stem_colors=(rgb("4f3f55"), rgb("6f7d55")), fruit=bunch, fruit_count=7,
            flower=((rgb("7c58b0"), rgb("b896e0")), (rgb("e0b020"), rgb("f6dc50"))), finish="matte", wave=.05,
            spokes=14, rings=3, per_node=1, droop=.3, kids=(3, 2), apart=.5, fruit_reach=.95, **SHAPE)


export_models(build, ("seedling", "growing", "blooming", "blooming-fruit", "dormant"))
