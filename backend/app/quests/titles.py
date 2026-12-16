from collections import defaultdict
from collections.abc import Iterable

from app.models import QuestKind

TITLES = {
    QuestKind.water: "Water the {}",
    QuestKind.protect: "Shelter the {}",
    QuestKind.bring_out: "Bring the {} back out",
    QuestKind.look_in: "Look in on the {}",
}


CHECK_BACK_TITLE = "Check back on the {}"


def quest_title(
    kind: QuestKind, plant_name: str, check_back: bool = False, bed: str | None = None, place: str | None = None
) -> str:
    """A vegetable bed is watered, sheltered and brought out as one, so those quests name the bed rather than its
    first planting. A plant named like one somewhere else is told apart by its `place`."""
    named = bed is not None and kind is not QuestKind.look_in
    title = (CHECK_BACK_TITLE if check_back else TITLES[kind]).format(bed if named else plant_name)
    return title if named else apart(title, place)


def apart(name: str, place: str | None) -> str:
    return name if place is None else f"{name} ({place})"


def places_apart(plants: Iterable[tuple[int, str, str | None]]) -> dict[int, str]:
    """The place of each plant, by id, whose name a plant in another place shares: it is what tells them apart."""
    plants = list(plants)
    places = defaultdict(set)
    for _, name, place in plants:
        places[name].add(place)
    return {id: place for id, name, place in plants if place is not None and len(places[name]) > 1}
