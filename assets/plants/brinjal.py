from kit import export_models, rgb
from species import BROAD, pepper, solanum

PURPLE = (rgb("240a2e"), rgb("8a52a8"))
CALYX = ((rgb("4a6435"), rgb("8ea263")), .34, -.55, 1.1)
egg = pepper(PURPLE, PURPLE, .165, sides=10, stalk=.2, cap=CALYX, profile=[
    (0, 0), (.04, .22), (.15, .35), (.4, .41), (.68, .39), (.88, .27), (1, 0)])


# A brinjal is 30 by 24 in: broad leaves on shoots spread a little wider than the peppers'.
SHAPE = {"lengths": (.12, .4, .16), "angle": 24, "rise": 16}


def build(plant, stage, look):
    solanum(plant, stage, look, seed=41, height={"growing": 1., "blooming": 1.25, "dormant": .88}.get(stage, .3),
            outline=BROAD, leaf_size=.21, leaf_width=.95, dark=rgb("46703c"), light=rgb("a9c688"),
            rib=rgb("8a6f8e"), stem_colors=(rgb("4f3f55"), rgb("6f7d55")), fruit=egg, fruit_count=6,
            flower=((rgb("7c58b0"), rgb("b896e0")), (rgb("e0b020"), rgb("f6dc50"))), finish="matte", wave=.05,
            spokes=14, rings=3, per_node=1, droop=.3, kids=(3, 2), apart=.9, fruit_reach=.8, **SHAPE)


export_models(build, ("seedling", "growing", "blooming", "blooming-fruit", "dormant"))
