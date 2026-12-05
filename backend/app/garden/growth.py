from app.models import Stage

GROWTH = (Stage.seedling, Stage.growing, Stage.blooming)


def grows(before: Stage, after: Stage) -> bool:
    if after is Stage.dormant or before is after:
        return False
    return before is Stage.dormant or GROWTH.index(after) > GROWTH.index(before)
