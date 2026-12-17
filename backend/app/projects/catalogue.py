from dataclasses import dataclass
from enum import StrEnum

from app.farm.sketches import Act
from app.farm.visitors import Body
from app.models import Category, LogAction
from app.season import Season


class StepKind(StrEnum):
    harvest_plants = "harvest_plants"
    first_flowers = "first_flowers"
    visitors_met = "visitors_met"
    jars_made = "jars_made"
    methods_made = "methods_made"
    pieces_placed = "pieces_placed"
    frost_nights_sheltered = "frost_nights_sheltered"
    plants_logged = "plants_logged"
    meadow_sown = "meadow_sown"
    trials_finished = "trials_finished"
    pieces_made = "pieces_made"
    behaviours_sketched = "behaviours_sketched"
    butterflies_raised = "butterflies_raised"
    nest_box_fledglings = "nest_box_fledglings"
    honey_jars = "honey_jars"


# `category` narrows the plants harvested or logged, `body` the visitors met, `seasons` counts first flowers within one
# year's run of those seasons, and `actions` are the care log entries that count a plant as logged. Jars made counts
# every batch made in the kitchen, methods made each method once. Pieces made counts the `piece` made at the workshop
# bench, or with `each_season` the seasons one was made in, whatever the year. `acts` narrows the sketches counted, and
# `wet` counts only those kept on a day with measurable rain.
@dataclass(frozen=True)
class Step:
    kind: StepKind
    target: int
    label: str
    category: Category | None = None
    body: Body | None = None
    seasons: tuple[Season, ...] = ()
    actions: tuple[LogAction, ...] = ()
    piece: str | None = None
    each_season: bool = False
    acts: tuple[Act, ...] = ()
    wet: bool = False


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


PICKED, SOWN, MOVED_ON, BLOOMED, SAVED = (
    (LogAction.picked,), (LogAction.sown,), (LogAction.potted_up, LogAction.planted_out), (LogAction.grew,),
    (LogAction.seed_saved,),
)


def logged(target: int, label: str, actions: tuple[LogAction, ...], category: Category | None = None) -> Step:
    return Step(StepKind.plants_logged, target, label, category=category, actions=actions)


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
        Project(
            "wild_acre", "Wild Acre", "Sow a plot of your land as a native meadow.", None, 250,
            (Step(StepKind.meadow_sown, 1, "Meadows sown"),),
        ),
        Project(
            "seed_keeper", "Seed Keeper", "Save seed into the tin from three different plants.", None, 200,
            (logged(3, "Plants saved from", SAVED),),
        ),
        Project(
            "tested_first", "Tested First", "See two trials through to harvest age in the trial bed.", None, 300,
            (Step(StepKind.trials_finished, 2, "Trials finished"),),
        ),
        Project(
            "raised_here", "Raised Here", "See two butterflies through from eggs laid on your plants.", None, 250,
            (Step(StepKind.butterflies_raised, 2, "Butterflies raised"),),
        ),
        Project(
            "full_nest", "Full Nest", "Watch young birds of two kinds fledge from your nest boxes.", None, 300,
            (Step(StepKind.nest_box_fledglings, 2, "Kinds fledged"),),
        ),
        Project(
            "honey_shelf", "Honey Shelf", "Take six jars of honey from the hive.", None, 200,
            (Step(StepKind.honey_jars, 6, "Jars of honey taken"),),
        ),
        Project(
            "seed_tray", "Seed Tray", "Sow three plants this spring and see two come up.", Season.spring, 80,
            (logged(3, "Plants sown", SOWN), logged(2, "Seedlings up", (LogAction.sprouted,))),
        ),
        Project(
            "moving_on", "Moving On", "Pot up or plant out two plants this spring.", Season.spring, 60,
            (logged(2, "Plants potted up or out", MOVED_ON),),
        ),
        Project(
            "spring_blossom", "Spring Blossom", "Three plants come into bloom this spring.", Season.spring, 60,
            (logged(3, "Plants in bloom", BLOOMED),),
        ),
        Project(
            "summer_basket", "Summer Basket", "Pick from four plants this summer.", Season.summer, 60,
            (logged(4, "Plants picked", PICKED),),
        ),
        Project(
            "fruit_bowl", "Fruit Bowl", "Pick fruit from two plants this summer.", Season.summer, 60,
            (logged(2, "Fruiting plants picked", PICKED, Category.fruiting),),
        ),
        Project(
            "cut_and_come_again", "Cut and Come Again", "Cut from three herbs this summer.", Season.summer, 60,
            (logged(3, "Herbs cut", PICKED, Category.leafy_herb),),
        ),
        Project(
            "seed_heads", "Seed Heads", "Gather seed heads or the last flowers from two plants this autumn.",
            Season.autumn, 60,
            (logged(2, "Flowering plants picked", PICKED, Category.flowering),),
        ),
        Project(
            "first_frost", "First Frost", "Have your tender plants under shelter on a frosty autumn night.",
            Season.autumn, 60,
            (Step(StepKind.frost_nights_sheltered, 1, "Frost nights sheltered"),),
        ),
        Project(
            "last_of_the_harvest", "Last of the Harvest", "Pick from three plants this autumn.", Season.autumn, 60,
            (logged(3, "Plants picked", PICKED),),
        ),
        Project(
            "windowsill_herbs", "Windowsill Herbs", "Cut from two herbs over the winter.", Season.winter, 60,
            (logged(2, "Herbs cut", PICKED, Category.leafy_herb),),
        ),
        Project(
            "early_starts", "Early Starts", "Sow two plants indoors before spring comes.", Season.winter, 60,
            (logged(2, "Plants sown", SOWN),),
        ),
        Project(
            "shelf_of_summer", "A Shelf of Summer",
            "Make five different jars, bottles or bunches in the kitchen this summer.", Season.summer, 60,
            (Step(StepKind.methods_made, 5, "Methods made"),),
        ),
        Project(
            "well_stocked", "Well Stocked", "Fill a pantry shelf with twelve batches made from your own harvest.", None,
            150,
            (Step(StepKind.jars_made, 12, "Batches made"),),
        ),
        Project(
            "wall_of_flowers", "A Wall of Flowers", "Make three frames of flowers pressed from your own garden.", None,
            150,
            (Step(StepKind.pieces_made, 3, "Frames made", piece="frame"),),
        ),
        Project(
            "four_doors", "Four Doors", "Make a wreath for the cottage door in each of the four seasons.", None, 200,
            (Step(StepKind.pieces_made, 4, "Seasons with a wreath", piece="wreath", each_season=True),),
        ),
        Project(
            "morning_person", "Morning Person", "Sketch five songbirds singing at dawn.", None, 200,
            (Step(StepKind.behaviours_sketched, 5, "Dawn songs sketched", acts=(Act.sing,)),),
        ),
        Project(
            "wet_weather", "Wet Weather", "Sketch three things the visitors do on a day of rain.", None, 150,
            (Step(StepKind.behaviours_sketched, 3, "Acts sketched on a rainy day", wet=True),),
        ),
    )
}
