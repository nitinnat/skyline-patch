from kit import export_models, rgb
from species import PEPPER, pepper, solanum

YELLOW = (rgb("c9960f"), rgb("f8dc4a"))
GREEN = (rgb("3f7a22"), rgb("8cc04a"))
pod = pepper(YELLOW, GREEN, .18, curl=.3, sides=8, stalk=.16, profile=[
    (0, 0), (.02, .055), (.08, .07), (.3, .066), (.55, .054), (.78, .036), (.93, .018), (1, 0)])


def build(plant, stage, look):
    solanum(plant, stage, look, seed=23, height={"growing": .87, "blooming": 1.09, "dormant": .76}.get(stage, .3),
            outline=PEPPER, leaf_size=.15, leaf_width=.68, dark=rgb("2a5c29"), light=rgb("76ab46"),
            rib=rgb("86b45a"), stem_colors=(rgb("3d6a2e"), rgb("7da152")), fruit=pod, fruit_count=9,
            flower=((rgb("e6e8dc"), rgb("fbfbf4")), (rgb("c8c070"), rgb("eae0a0"))), kids=(4, 2), apart=.3)


export_models(build, ("seedling", "growing", "blooming", "blooming-fruit", "dormant"))
