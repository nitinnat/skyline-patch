from kit import export_models
from species import pothos


def build(plant, stage, look):
    pothos(plant, stage, look, seed=83)


export_models(build)
