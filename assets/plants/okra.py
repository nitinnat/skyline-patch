from kit import export_models
from species import okra

HEIGHT = {"growing": 1.34, "blooming": 1.67, "dormant": 1.17}


def build(plant, stage, look):
    okra(plant, stage, look, seed=53, height=HEIGHT.get(stage))


export_models(build, ("seedling", "growing", "blooming", "blooming-fruit", "dormant"))
