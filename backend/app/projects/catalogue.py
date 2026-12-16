from dataclasses import dataclass
from enum import StrEnum

from app.farm.visitors import Body
from app.models import Category
from app.season import Season


class StepKind(StrEnum):
    harvest_plants = "harvest_plants"
    first_flowers = "first_flowers"
    visitors_met = "visitors_met"
    pieces_placed = "pieces_placed"
    frost_nights_sheltered = "frost_nights_sheltered"


# `category` narrows the plants harvested, `body` the visitors met, and `seasons` counts first flowers within one
# year's run of those seasons.
@dataclass(frozen=True)
class Step:
    kind: StepKind
    target: int
    label: str
    category: Category | None = None
    body: Body | None = None
    seasons: tuple[Season, ...] = ()


# A project with a season counts only what happened in that season, comes back each year, and is claimed once a
# year; one without runs from the start and is claimed once.
@dataclass(frozen=True)
class Project:
    key: str
    name: str
    blurb: str
    season: Season | None
    purse: int
    steps: tuple[Step, ...]


PROJECTS = {
    project.key: project
    for project in (
        Project(
            "first_fruits", "First Fruits", "Bring in a first harvest from three different plants.", None, 200,
            (Step(StepKind.harvest_plants, 3, "Plants harvested"),),
        ),
        Project(
            "herb_shelf", "Herb Shelf", "Pick from three herbs, enough to keep a shelf of them going.", None, 200,
            (Step(StepKind.harvest_plants, 3, "Herbs picked", category=Category.leafy_herb),),
        ),
        Project(
            "pollinator_patch", "Pollinator Patch", "Four plants in their first flower over one spring and summer.",
            None, 300,
            (Step(StepKind.first_flowers, 4, "Plants in first flower", seasons=(Season.spring, Season.summer)),),
        ),
        Project(
            "bird_table", "Bird Table", "Meet five kinds of bird on the farm.", None, 250,
            (Step(StepKind.visitors_met, 5, "Birds met", body=Body.bird),),
        ),
        Project(
            "winter_keeper", "Winter Keeper", "See your tender plants through five frosty nights under shelter.",
            Season.winter, 400,
            (Step(StepKind.frost_nights_sheltered, 5, "Frost nights sheltered"),),
        ),
        Project(
            "settled_in", "Settled In", "Make the farm your own with six pieces set out.", None, 150,
            (Step(StepKind.pieces_placed, 6, "Pieces set out"),),
        ),
    )
}
