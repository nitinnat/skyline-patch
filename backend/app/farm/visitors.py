from enum import StrEnum


class Body(StrEnum):
    bird = "bird"
    butterfly = "butterfly"
    moth = "moth"
    bee = "bee"
    mammal = "mammal"
    amphibian = "amphibian"
    bat = "bat"
    beetle = "beetle"


# The field guide's visitors, in the guide's order, with the body each is drawn with. `frontend/src/world/visitors.ts`
# mirrors these keys with each visitor's rules and colours.
VISITORS = {
    "american_robin": Body.bird,
    "american_goldfinch": Body.bird,
    "black_capped_chickadee": Body.bird,
    "house_wren": Body.bird,
    "song_sparrow": Body.bird,
    "northern_cardinal": Body.bird,
    "dark_eyed_junco": Body.bird,
    "eastern_bluebird": Body.bird,
    "blue_jay": Body.bird,
    "eastern_screech_owl": Body.bird,
    "great_horned_owl": Body.bird,
    "black_capped_chickadee_fledgling": Body.bird,
    "eastern_bluebird_fledgling": Body.bird,
    "house_wren_fledgling": Body.bird,
    "monarch": Body.butterfly,
    "eastern_tiger_swallowtail": Body.butterfly,
    "cabbage_white": Body.butterfly,
    "red_admiral": Body.butterfly,
    "painted_lady": Body.butterfly,
    "clouded_sulphur": Body.butterfly,
    "spring_azure": Body.butterfly,
    "mourning_cloak": Body.butterfly,
    "luna_moth": Body.moth,
    "rosy_maple_moth": Body.moth,
    "miller_moth": Body.moth,
    "winter_moth": Body.moth,
    "io_moth": Body.moth,
    "polyphemus_moth": Body.moth,
    "five_spotted_hawk_moth": Body.moth,
    "isabella_tiger_moth": Body.moth,
    "honeybee": Body.bee,
    "bumblebee": Body.bee,
    "flower_fly": Body.bee,
    "mason_bee": Body.bee,
    "green_darner": Body.bee,
    "eastern_cottontail": Body.mammal,
    "eastern_chipmunk": Body.mammal,
    "gray_squirrel": Body.mammal,
    "american_toad": Body.amphibian,
    "green_frog": Body.amphibian,
    "big_brown_bat": Body.bat,
    "eastern_red_bat": Body.bat,
    "common_eastern_firefly": Body.beetle,
}
