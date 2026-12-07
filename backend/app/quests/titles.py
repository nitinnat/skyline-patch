from app.models import QuestKind

TITLES = {
    QuestKind.water: "Water the {}",
    QuestKind.protect: "Shelter the {}",
    QuestKind.bring_out: "Bring the {} back out",
    QuestKind.look_in: "Look in on the {}",
}


CHECK_BACK_TITLE = "Check back on the {}"


def quest_title(kind: QuestKind, plant_name: str, check_back: bool = False, bed: str | None = None) -> str:
    """A vegetable bed is watered as one, so its Water quest names the bed rather than its first planting."""
    name = bed if bed is not None and kind is QuestKind.water else plant_name
    return (CHECK_BACK_TITLE if check_back else TITLES[kind]).format(name)
