from kit import export_models
from species import cherry_tree

HEIGHT = {"growing": 1.72, "blooming": 2.15, "dormant": 1.5}


def build(plant, stage, look):
    cherry_tree(plant, stage, look, seed=71, height=HEIGHT.get(stage, 1.72))


export_models(build, ("seedling", "growing", "blooming", "blooming-fruit", "dormant", "autumn"))
