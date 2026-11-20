from app.models import QuestKind

TITLES = {
    QuestKind.water: "Water the {}",
    QuestKind.protect: "Shelter the {}",
    QuestKind.bring_out: "Bring the {} back out",
    QuestKind.look_in: "Look in on the {}",
}


def quest_title(kind: QuestKind, plant_name: str) -> str:
    return TITLES[kind].format(plant_name)
