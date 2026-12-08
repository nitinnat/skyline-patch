from kit import export_models
from species import lemon_tree

HEIGHT = {"growing": 1.54, "blooming": 1.92, "dormant": 1.35}


def build(plant, stage, look):
    lemon_tree(plant, stage, look, seed=61, height=HEIGHT.get(stage))


export_models(build, ("seedling", "growing", "blooming", "blooming-fruit", "dormant"))
