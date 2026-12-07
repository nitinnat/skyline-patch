from app.models import PotSize, QuestKind, Stage, Sun

REWARD = {QuestKind.water: 10, QuestKind.protect: 15, QuestKind.bring_out: 10, QuestKind.look_in: 5}
STAGE_FACTOR = {Stage.seedling: 0.7, Stage.growing: 1.0, Stage.blooming: 0.8, Stage.dormant: 3.0}
SIZE_FACTOR = {PotSize.S: 0.7, PotSize.M: 1.0, PotSize.L: 1.4}
SUN_FACTOR = {Sun.S: 0.85, Sun.SW: 0.85, Sun.W: 0.85, Sun.SE: 1.0, Sun.E: 1.0, Sun.N: 1.2, Sun.NE: 1.2, Sun.NW: 1.2}
SHELTERED_SUN_FACTOR = 1.2
INDOOR_DRYING = 1.3
TRAY_DRYING = 0.6
MIN_INTERVAL_DAYS, MAX_INTERVAL_DAYS = 1, 30
RAIN_RESET_IN = 0.25
FORECAST_REST_MIN_INTERVAL = 2
SOIL_WET_NUDGE, MAX_FACTOR = 1.15, 2.0
EARLY_WATER_NUDGE, MIN_FACTOR = 0.9, 0.5
BRING_OUT_CLEAR_DAYS = 3
CHECK_BACK_DAYS = 3
FROST_F, HEAT_F, WINDY_MPH = 32, 95, 30
LEVEL_TWO_XP, WEEK_XP, LEVEL_GROWTH = 160, 315, 0.6


def temp_factor(max_f: float | None) -> float:
    if max_f is None:
        return 1.0
    if max_f < 50:
        return 2.0
    if max_f < 70:
        return 1.4
    if max_f < 85:
        return 1.0
    if max_f < 95:
        return 0.7
    return 0.5


def level_need(level: int) -> int:
    return min(WEEK_XP, round(LEVEL_TWO_XP * level**LEVEL_GROWTH))


def level_progress(xp: int) -> tuple[int, int, int]:
    level = 1
    while xp >= level_need(level):
        xp -= level_need(level)
        level += 1
    return level, xp, level_need(level)
