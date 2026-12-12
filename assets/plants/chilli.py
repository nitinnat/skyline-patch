from kit import export_models, rgb
from species import PEPPER, pepper, solanum

RED = (rgb("a3150f"), rgb("f2452c"))
GREEN = (rgb("3f7a22"), rgb("8cc04a"))
pod = pepper(RED, GREEN, .2, curl=.3, sides=7, stalk=.16, profile=[
    (0, 0), (.02, .06), (.08, .078), (.3, .072), (.55, .058), (.78, .038), (.93, .018), (1, 0)])


# Growing, a chilli is narrow and upright: long shoots held close to the stem, their leaves angled up.
GROWING = {"lengths": (.12, .4, .16), "angle": 17, "rise": 15}


def build(plant, stage, look):
    shape = {"angle": 24, **(GROWING if stage == "growing" else {})}
    solanum(plant, stage, look, seed=23, height={"growing": .95, "blooming": 1.2, "dormant": .82}.get(stage, .3),
            outline=PEPPER, leaf_size=.14, leaf_width=.56, dark=rgb("2a5c29"), light=rgb("76ab46"),
            rib=rgb("86b45a"), stem_colors=(rgb("3d6a2e"), rgb("7da152")), fruit=pod, fruit_count=7,
            flower=((rgb("e6e8dc"), rgb("fbfbf4")), (rgb("c8c070"), rgb("eae0a0"))), kids=(4, 2), apart=.3, fruit_reach=.85,
            **shape)


export_models(build, ("seedling", "growing", "blooming", "blooming-fruit", "dormant"))
