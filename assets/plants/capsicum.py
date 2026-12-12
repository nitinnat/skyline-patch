from kit import export_models, rgb
from species import PEPPER, pepper, solanum

GREEN = (rgb("1f5a22"), rgb("5fae3c"))
RED = (rgb("8f1a14"), rgb("e0402a"))
bell = pepper(GREEN, RED, .13, lobes=4, depth=.13, sides=12, stalk=.2, profile=[
    (.1, 0), (0, .22), (.03, .42), (.1, .5), (.3, .52), (.55, .5), (.78, .46), (.92, .38), (1, .2), (.97, 0)])


# Growing, a capsicum is the chilli's height and spread (24 by 18 in); its broad oval leaves make it the fuller of the two.
GROWING = {"lengths": (.12, .4, .16), "angle": 15, "rise": 18}


def build(plant, stage, look):
    shape = GROWING if stage == "growing" else {}
    solanum(plant, stage, look, seed=11, height={"growing": .87, "blooming": 1.09, "dormant": .76}.get(stage, .3),
            outline=PEPPER, leaf_size=.19, leaf_width=1.05, dark=rgb("2b5e2b"), light=rgb("7db24a"),
            rib=rgb("8dbb5e"), stem_colors=(rgb("3d6a2e"), rgb("7da152")), fruit=bell, fruit_count=4,
            flower=((rgb("e6e8dc"), rgb("fbfbf4")), (rgb("d8d070"), rgb("f2e8a0"))), **shape)


export_models(build, ("seedling", "growing", "blooming", "blooming-fruit", "dormant"))
