from app.models import QuestKind

TITLES = {
    QuestKind.water: "Water the {}",
    QuestKind.protect: "Shelter the {}",
    QuestKind.bring_out: "Bring the {} back out",
    QuestKind.look_in: "Look in on the {}",
}


CHECK_BACK_TITLE = "Check back on the {}"


def quest_title(kind: QuestKind, plant_name: str, check_back: bool = False) -> str:
    return (CHECK_BACK_TITLE if check_back else TITLES[kind]).format(plant_name)
