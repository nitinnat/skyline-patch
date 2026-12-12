from kit import export_models, rgb
from species import PEPPER, pepper, solanum

WAX = (rgb("c4ad35"), rgb("f6ec96"))
GREEN = (rgb("8aa53a"), rgb("d3e38c"))
pod = pepper(WAX, GREEN, .21, curl=.16, lobes=3, depth=.07, sides=9, stalk=.16, finish="waxy", profile=[
    (0, 0), (.02, .1), (.09, .155), (.3, .16), (.55, .14), (.78, .1), (.93, .05), (1, 0)])


# Growing, a banana pepper stands between the chilli and the capsicum: an open bush about as tall as it is wide.
GROWING = {"lengths": (.1, .36, .16), "angle": 26, "rise": 10}


def build(plant, stage, look):
    shape = {"angle": 50, **(GROWING if stage == "growing" else {})}
    solanum(plant, stage, look, seed=37, height={"growing": .72, "blooming": .9, "dormant": .64}.get(stage, .3),
            outline=PEPPER, leaf_size=.17, leaf_width=.9, dark=rgb("335f2c"), light=rgb("84b450"),
            rib=rgb("90bc62"), stem_colors=(rgb("3d6a2e"), rgb("7da152")), fruit=pod, fruit_count=6,
            flower=((rgb("e6e8dc"), rgb("fbfbf4")), (rgb("c8c070"), rgb("eae0a0"))), apart=.8, fruit_reach=.9, **shape)


export_models(build, ("seedling", "growing", "blooming", "blooming-fruit", "dormant"))
