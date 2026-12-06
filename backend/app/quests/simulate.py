import math
import random
from collections import Counter
from dataclasses import dataclass, replace
from datetime import date, timedelta
from typing import Literal

from app.farm.catalogue import CATALOGUE, HOME, LAND, Item, Plot, Upgrade
from app.interior.catalogue import FURNITURE, Piece
from app.models import PotSize, QuestKind, Stage, Sun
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
Ware = Item | Piece
# The farm shop's pieces and the cottage's, bought from the same coins.
WARES: tuple[Ware, ...] = (*CATALOGUE, *FURNITURE)
# One of every piece, and more of some.
WANTED = Counter({ware.key: 1 for ware in WARES}) | Counter(
    fence=12, stepping_stone=14, flower_bed=6, signpost=2, barrel=2, lantern=3, bench=2, trellis_arch=2,
    garden_chair=2, dining_chair=4, kitchen_stool=2,
)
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


def garden() -> dict[int, PotFacts]:
    pots = {}
    for sun, rain_reaches, planted in AREAS:
        for size, name, stage in planted:
            interval, coldest, hottest, gust = PROFILES[name]
            pot_id = len(pots) + 1
            plant = PlantFacts(pot_id, name, stage, interval, coldest, hottest, gust, None)
            pots[pot_id] = PotFacts(pot_id, size, False, 1.0, sun, rain_reaches, (plant,), None, None)
    return pots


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


def season_of(ware: Ware) -> Season | None:
    return ware.season if isinstance(ware, Item) else None


def in_stock(ware: Ware, level: int, season: Season) -> bool:
    return ware.level <= level and season_of(ware) in (None, season)


def saved_for(ware: Ware) -> bool:
    return not season_of(ware) and ware.price > SAVED_FOR


def on_shelf(level: int, season: Season, wanted: Counter[str]) -> list[Ware]:
    return [ware for ware in WARES if wanted[ware.key] and in_stock(ware, level, season) and not saved_for(ware)]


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
    """The next home upgrade he has the level for, else the next plot: the home is the view he sees every day. Once
    the shelf is empty too, the next piece he saves for."""
    kinds = (Upgrade, Plot) if shelf else (Upgrade, Plot, Item, Piece)
    return next((goal for kind in kinds for goal in goals if isinstance(goal, kind) and goal.level <= level), None)


def simulate(pattern: Pattern, seed: int = 1, start: date = START, days: int = DAYS) -> list[Day]:
    """Goals are bought one at a time in level order, which keeps the upgrades in theirs. While one is unlocked he puts
    a share of his coins by for it, and once nothing else is left to buy, all of them."""
    rng = random.Random(seed)
    weather = year_of_weather(rng, start, days)
    pots = garden()
    wanted = WANTED.copy()
    goals: list[Goal] = sorted([*LAND, *HOME, *filter(saved_for, WARES)], key=lambda goal: goal.level)
    coins = xp = put_by = 0
    played = []
    for n in range(days):
        today = start + timedelta(days=n)
        window = {day: weather[day] for day in weather if -PAST_DAYS <= (day - today).days <= FORECAST_DAYS}
        earned = 0
        for quest in generate_quests(list(pots.values()), window, today):
            if rng.random() < ANSWER_RATE:
                pots[quest.pot_id] = answer(pots[quest.pot_id], quest, pattern, today)
                earned += quest.reward_coins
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
                bought=(*((goal.key,) if reached else ()), *(item.key for item in bought)),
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
