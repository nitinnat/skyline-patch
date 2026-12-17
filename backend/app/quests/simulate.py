import math
import random
from collections import Counter
from dataclasses import dataclass, replace
from datetime import date, timedelta
from typing import Literal

from app.animals.catalogue import ANIMALS, Animal
from app.farm.catalogue import BEDS, CATALOGUE, GREENHOUSE, HOME, LAND, Item, Plot, Upgrade
from app.interior.catalogue import FURNITURE, Piece
from app.models import Limit, PotSize, QuestKind, Stage, Sun
from app.projects.catalogue import PROJECTS, Project, StepKind
from app.projects.progress import Facts, last_run, status
from app.quests.economy import MAX_FACTOR, SOIL_WET_NUDGE, level_progress
from app.quests.rules import PlantFacts, PotFacts, QuestDraft, generate_quests
from app.season import Season, season_on
from app.weather.client import PAST_DAYS, DayWeather

Pattern = Literal["watered", "soil_wet"]

START = date(2027, 3, 1)
LATITUDE = 40.0
DAYS = 365
ANSWER_RATE = 0.8
FORECAST_DAYS = 3
# The share of each day's coins he puts by while a plot of land, a home upgrade or a piece he saves for is for sale.
SAVE_SHARE = 0.8
# Pieces dearer than this are saved for like land, one at a time, once the home and the land are bought.
SAVED_FOR = 800
Ware = Item | Piece | Animal
# The farm shop's pieces, the cottage's and the animals he adopts, bought from the same coins.
WARES: tuple[Ware, ...] = (*CATALOGUE, *FURNITURE, *ANIMALS)
# One of every piece and as many animals as the farm takes, and more of some pieces.
WANTED = Counter({ware.key: 1 for ware in WARES}) | Counter({animal.key: animal.cap - animal.home for animal in ANIMALS}) | Counter(
    fence=12, stepping_stone=14, flower_bed=6, signpost=2, barrel=2, lantern=3, bench=2, trellis_arch=2,
    garden_chair=2, dining_chair=4, kitchen_stool=2,
)
# The simulation grows no fruit or flowers, sows nothing, makes no jars, meets or sketches no visitors, raises no
# butterflies, keeps no hive, sows no meadow, saves no seed, tries nothing and makes nothing at the workshop bench, so the
# projects that count them are claimed on the day a first year typically finishes them, or the seasonal ones this many
# days into each run of their season. The others count the pieces bought and the frosty nights sheltered, as the game
# does.
CLAIM_DAYS = {
    "bird_table": 30, "herb_shelf": 45, "wild_acre": 75, "pollinator_patch": 100, "first_fruits": 120, "well_stocked": 150,
    "tested_first": 170, "seed_keeper": 200, "wall_of_flowers": 230, "four_doors": 330, "wet_weather": 60,
    "morning_person": 90, "raised_here": 150, "full_nest": 180, "honey_shelf": 200,
}
SEASON_CLAIM_DAY = 45
COUNTED = {StepKind.pieces_placed, StepKind.frost_nights_sheltered}
# name: water interval in days, coldest and hottest temperature in F, strongest gust in mph
PROFILES = {
    "Basil": (2, 50, 95, 30),
    "Tomato": (2, 50, 95, 30),
    "Marigold": (3, 40, 95, 35),
    "Aloe": (14, 40, 105, 40),
    "Rosemary": (7, 20, 100, 45),
    "Fern": (3, 40, 90, 25),
    "Mint": (2, 20, 90, 35),
    "Lavender": (7, 15, 100, 40),
}
# sun, rain reaches, pots of (size, plant, stage)
AREAS = (
    (
        Sun.SE,
        False,
        (
            (PotSize.M, "Basil", Stage.growing),
            (PotSize.L, "Tomato", Stage.blooming),
            (PotSize.S, "Aloe", Stage.dormant),
            (PotSize.M, "Mint", Stage.growing),
        ),
    ),
    (
        Sun.SW,
        True,
        (
            (PotSize.L, "Rosemary", Stage.growing),
            (PotSize.M, "Fern", Stage.growing),
            (PotSize.S, "Mint", Stage.seedling),
            (PotSize.L, "Lavender", Stage.blooming),
        ),
    ),
    (
        Sun.N,
        True,
        (
            (PotSize.M, "Marigold", Stage.blooming),
            (PotSize.M, "Fern", Stage.growing),
            (PotSize.S, "Basil", Stage.seedling),
            (PotSize.L, "Tomato", Stage.growing),
        ),
    ),
)


@dataclass(frozen=True)
class Day:
    day: int
    earned: int
    coins: int
    level: int
    owned: int
    furnished: int
    collected: int
    land: int
    home: int
    put_by: int
    bought: tuple[str, ...]
    claimed: tuple[str, ...]
    waiting: bool


def year_of_weather(rng: random.Random, start: date, days: int) -> dict[date, DayWeather]:
    """Seasons for latitude 40N: highs near 38F in January and 90F in July, rain on about a quarter of days."""
    weather = {}
    for n in range(-PAST_DAYS, days + FORECAST_DAYS):
        day = start + timedelta(days=n)
        season = math.cos(2 * math.pi * (day.timetuple().tm_yday - 200) / 365)
        high = 64 + 26 * season + rng.gauss(0, 7)
        low = high - rng.uniform(14, 24)
        rain = rng.expovariate(1 / 0.4) if rng.random() < 0.27 else 0.0
        gust = rng.uniform(40, 55) if rng.random() < 0.04 else rng.uniform(8, 28)
        weather[day] = DayWeather(day, round(low, 1), round(high, 1), round(rain, 2), round(gust, 1))
    return weather


# A bed is planted the week it is bought: one more pot to water, and plants to look in on.
BED_PLANTS = (("Tomato", Stage.growing), ("Basil", Stage.seedling))
BED_KEYS = {bed.key for bed in BEDS}


def plant(plant_id: int, name: str, stage: Stage) -> PlantFacts:
    return PlantFacts(plant_id, name, stage, *PROFILES[name], None)


def garden() -> dict[int, PotFacts]:
    pots = {}
    for sun, rain_reaches, planted in AREAS:
        for size, name, stage in planted:
            pot_id = len(pots) + 1
            planted = (plant(pot_id, name, stage),)
            pots[pot_id] = PotFacts(pot_id, size, False, 1.0, sun, rain_reaches, planted, None, None)
    return pots


def planted_bed(pot_id: int) -> PotFacts:
    plants = tuple(plant(pot_id * 10 + i, name, stage) for i, (name, stage) in enumerate(BED_PLANTS))
    return PotFacts(pot_id, PotSize.L, False, 1.0, Sun.S, True, plants, None, None)


def answer(pot: PotFacts, quest: QuestDraft, pattern: Pattern, today: date) -> PotFacts:
    match quest.kind:
        case QuestKind.water if pattern == "watered":
            return replace(pot, last_watered_on=today)
        case QuestKind.water:
            return replace(
                pot, last_soil_wet_on=today, interval_factor=min(MAX_FACTOR, pot.interval_factor * SOIL_WET_NUDGE)
            )
        case QuestKind.protect:
            return replace(pot, sheltered=True, sheltered_spans=(*pot.sheltered_spans, (today, None)))
        case QuestKind.bring_out:
            start, _ = pot.sheltered_spans[-1]
            return replace(pot, sheltered=False, sheltered_spans=(*pot.sheltered_spans[:-1], (start, today)))
        case QuestKind.look_in:
            return replace(pot, plants=tuple(replace(plant, last_looked_on=today) for plant in pot.plants))


def done(project: Project, n: int, today: date, facts: Facts) -> bool:
    if project.key in CLAIM_DAYS:
        return n + 1 >= CLAIM_DAYS[project.key]
    if all(step.kind in COUNTED for step in project.steps):
        return status(project, facts, today).complete
    run = last_run(project.season, today, LATITUDE)[0]
    return today - timedelta(days=n) <= run <= today - timedelta(days=SEASON_CLAIM_DAY)


def finished(n: int, today: date, placed: int, sheltered: set[date]) -> list[tuple[str, int | None]]:
    facts = Facts(LATITUDE, placed=placed, frost_nights=frozenset(sheltered))
    return [
        (key, status(project, facts, today).year) for key, project in PROJECTS.items() if done(project, n, today, facts)
    ]


def season_of(ware: Ware) -> Season | None:
    return ware.season if isinstance(ware, Item) else None


def in_stock(ware: Ware, level: int, season: Season) -> bool:
    return ware.level <= level and season_of(ware) in (None, season)


def saved_for(ware: Ware) -> bool:
    return not season_of(ware) and ware.price > SAVED_FOR


def bed_goal(ware: Ware) -> bool:
    return ware in BEDS and not saved_for(ware)


def on_shelf(level: int, season: Season, wanted: Counter[str]) -> list[Ware]:
    return [
        ware for ware in WARES
        if wanted[ware.key] and in_stock(ware, level, season) and not saved_for(ware) and not bed_goal(ware)
    ]


def shop(coins: int, put_by: int, level: int, season: Season, wanted: Counter[str]) -> list[Ware]:
    """The cheapest wanted piece he can afford from the coins not put by for a goal, again and again, one of each before
    a second of any: while a piece he has none of is on the shelf he waits for it. Seasonal pieces come first, are saved
    for, and may take from the coins put by too, since they leave the shelf with their season."""
    bought = []

    def owned(ware: Ware) -> int:
        return WANTED[ware.key] - wanted[ware.key]

    while True:
        shelf = sorted(on_shelf(level, season, wanted), key=lambda ware: (not season_of(ware), owned(ware), ware.price))
        first = next((ware for ware in shelf if season_of(ware) or not owned(ware) or ware.price <= coins - put_by), None)
        if first is None or first.price > coins - (0 if season_of(first) else put_by):
            return bought
        coins -= first.price
        put_by = min(put_by, coins)
        wanted[first.key] -= 1
        bought.append(first)


Goal = Plot | Upgrade | Ware


def for_sale(level: int, goals: list[Goal], shelf: list[Ware]) -> Goal | None:
    """The next home upgrade he has the level for, else the next plot or vegetable bed: the home is the view he sees
    every day, and a bed is a real one waiting to be planted. Once the shelf is empty too, the next piece he saves
    for."""

    def rank(goal: Goal) -> int:
        return 1 if bed_goal(goal) else {Upgrade: 0, Plot: 1, Item: 2, Piece: 3}[type(goal)]

    ready = [goal for goal in goals if goal.level <= level and (shelf == [] or rank(goal) < 2)]
    return min(ready, key=rank, default=None)


def simulate(pattern: Pattern, seed: int = 1, start: date = START, days: int = DAYS) -> list[Day]:
    """Goals are bought one at a time in level order, which keeps the upgrades in theirs. While one is unlocked he puts
    a share of his coins by for it, and once nothing else is left to buy, all of them."""
    rng = random.Random(seed)  # noqa: S311  # a seeded, repeatable simulation, not a secret
    weather = year_of_weather(rng, start, days)
    pots = garden()
    wanted = WANTED.copy()
    goals: list[Goal] = sorted(
        [*LAND, *HOME, GREENHOUSE, *filter(bed_goal, BEDS), *filter(saved_for, WARES)], key=lambda goal: goal.level
    )
    coins = xp = put_by = 0
    played = []
    sheltered: set[date] = set()
    claims: set[tuple[str, int | None]] = set()
    for n in range(days):
        today = start + timedelta(days=n)
        window = {day: weather[day] for day in weather if -PAST_DAYS <= (day - today).days <= FORECAST_DAYS}
        earned = 0
        for quest in generate_quests(list(pots.values()), window, today):
            if rng.random() < ANSWER_RATE:
                pots[quest.pot_id] = answer(pots[quest.pot_id], quest, pattern, today)
                earned += quest.reward_coins
                if quest.kind is QuestKind.protect and quest.cause is Limit.cold:
                    sheltered.add(today)
        placed = sum(WANTED[item.key] - wanted[item.key] for item in CATALOGUE)
        claimed = [claim for claim in finished(n, today, placed, sheltered) if claim not in claims]
        claims.update(claimed)
        earned += sum(PROJECTS[key].purse for key, _ in claimed)
        coins += earned
        xp += earned
        level = level_progress(xp)[0]
        season = season_on(today, LATITUDE)
        shelf = on_shelf(level, season, wanted)
        goal = for_sale(level, goals, shelf)
        put_by = min(coins, put_by + round(earned * SAVE_SHARE)) if goal else 0
        reached = goal and coins >= goal.price and (put_by >= goal.price or not shelf)
        if reached:
            coins -= goal.price
            put_by = max(0, put_by - goal.price)
            goals.remove(goal)
            wanted[goal.key] -= isinstance(goal, Item | Piece)
        bought = shop(coins, put_by, level, season, wanted)
        coins -= sum(item.price for item in bought)
        put_by = min(put_by, coins)
        keys = (*((goal.key,) if reached else ()), *(item.key for item in bought))
        for _ in range(sum(key in BED_KEYS for key in keys)):
            pots[len(pots) + 1] = planted_bed(len(pots) + 1)
        played.append(
            Day(
                day=n + 1,
                earned=earned,
                coins=coins,
                level=level,
                owned=sum(WANTED.values()) - sum(wanted.values()),
                furnished=sum(WANTED[piece.key] - wanted[piece.key] for piece in FURNITURE),
                collected=sum(not wanted[item.key] for item in CATALOGUE if item.season),
                land=sum(plot not in goals for plot in LAND),
                home=sum(upgrade not in goals for upgrade in HOME),
                put_by=put_by,
                bought=keys,
                claimed=tuple(key for key, _ in claimed),
                waiting=bool(shelf := on_shelf(level, season, wanted)) or for_sale(level, goals, shelf) is not None,
            )
        )
    return played


def weekly_table(played: list[Day]) -> str:
    rows = [
        f"{'week':>4}  {'level':>5}  {'coins':>5}  {'earned':>6}  {'owned':>5}  {'collected':>9}  {'land':>4}  {'home':>4}"
        f"  {'cottage':>7}"
    ]
    for week in range(len(played) // 7):
        days = played[week * 7 : week * 7 + 7]
        end = days[-1]
        rows.append(
            f"{week + 1:>4}  {end.level:>5}  {end.coins:>5}  {sum(day.earned for day in days):>6}  {end.owned:>5}"
            f"  {end.collected:>9}  {end.land:>4}  {end.home:>4}  {end.furnished:>7}"
        )
    return "\n".join(rows)


if __name__ == "__main__":
    for pattern in ("watered", "soil_wet"):
        print(f"Water quests answered '{pattern}', starting {START}:\n{weekly_table(simulate(pattern))}\n")
