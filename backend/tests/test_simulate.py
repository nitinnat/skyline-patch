from collections import Counter
from datetime import timedelta
from itertools import pairwise

import pytest

from app.farm.catalogue import BEDS, CATALOGUE, GREENHOUSE, HOME, ITEMS, LAND
from app.interior.catalogue import FURNITURE
from app.projects.catalogue import PROJECTS
from app.quests.simulate import DAYS, LATITUDE, START, WANTED, WARES, saved_for, simulate, weekly_table
from app.season import season_on

FIRST_MONTHS = 90
LONGEST_WAIT = 10
FIRST_WEEKS = 6
SAVINGS_DAYS = 14
FORTNIGHT = 14
LONGEST_IDLE = 21
UPGRADE_WAIT = 28
BED_WAIT = 112


@pytest.fixture(scope="module", params=["watered", "soil_wet"])
def year(request):
    return simulate(request.param)


@pytest.fixture(scope="module", params=["watered", "soil_wet"])
def two_years(request):
    return simulate(request.param, days=2 * DAYS)


def test_the_simulation_is_deterministic():
    assert simulate("watered") == simulate("watered")
    assert simulate("watered") != simulate("watered", seed=2)


def test_level_two_comes_on_day_two_to_four(year):
    first = next(day.day for day in year if day.level >= 2)

    assert 2 <= first <= 4, f"Level 2 on day {first}.\n{weekly_table(year)}"


def test_something_new_to_buy_every_ten_days_through_the_first_three_months(year):
    buys = [0, *(day.day for day in year[:FIRST_MONTHS] if day.bought), FIRST_MONTHS]
    waits = [(start, end) for start, end in pairwise(buys) if end - start > LONGEST_WAIT]

    assert waits == [], f"Nothing bought between days {waits}.\n{weekly_table(year)}"


def test_every_week_of_the_first_six_weeks_brings_a_piece_he_did_not_have(year):
    owned: set[str] = set()
    quiet = []
    for week in range(FIRST_WEEKS):
        bought = {key for day in year[week * 7 : week * 7 + 7] for key in day.bought}
        if not bought - owned:
            quiet.append(week + 1)
        owned |= bought

    assert quiet == [], f"Nothing new in weeks {quiet}.\n{weekly_table(year)}"


def test_levels_two_and_three_each_add_pieces_to_the_shop():
    for level in (2, 3):
        assert len([item for item in CATALOGUE if item.level == level and not item.season]) >= 4, level


def assert_no_pile_up(played):
    piled = [
        (day.day, day.coins - day.put_by)
        for day in played
        if day.waiting
        and day.coins - day.put_by > sum(earlier.earned for earlier in played[max(0, day.day - SAVINGS_DAYS) : day.day])
    ]

    assert piled == [], f"Coins piled up on (day, coins) {piled[:5]}.\n{weekly_table(played)}"


def test_coins_never_pile_up_beyond_two_weeks_of_income_while_something_is_left_to_buy(year):
    assert_no_pile_up(year)


def test_coins_never_pile_up_in_the_second_year_either(two_years):
    assert_no_pile_up(two_years)


def test_the_cottage_gets_its_first_piece_in_the_first_fortnight(year):
    assert year[FORTNIGHT - 1].furnished > 0, weekly_table(year)


def test_the_cottage_is_furnished_by_the_middle_of_the_second_year(two_years):
    furnished = sum(WANTED[piece.key] for piece in FURNITURE)

    assert two_years[DAYS * 3 // 2].furnished == furnished, weekly_table(two_years)


def test_every_seasonal_piece_is_bought_in_its_own_season_within_the_year(year):
    bought = {
        key: season_on(START + timedelta(days=day.day - 1), LATITUDE) for day in year for key in day.bought
        if key in ITEMS and ITEMS[key].season
    }

    assert bought == {item.key: item.season for item in CATALOGUE if item.season}, weekly_table(year)


def test_the_east_meadow_is_bought_in_weeks_five_to_ten_and_all_the_land_by_week_forty(year):
    week = {key: (day.day - 1) // 7 + 1 for day in year for key in day.bought if key in {plot.key for plot in LAND}}

    assert 5 <= week["east_meadow"] <= 10 and set(week) == {plot.key for plot in LAND}, weekly_table(year)
    assert max(week.values()) <= 40, weekly_table(year)


def test_coins_never_sit_idle_with_nothing_to_buy_for_more_than_three_weeks(year):
    idle = longest = 0
    for day in year:
        idle = 0 if day.waiting else idle + 1
        longest = max(longest, idle)

    assert longest <= LONGEST_IDLE, f"Nothing to buy for {longest} days in a row.\n{weekly_table(year)}"


def test_each_home_upgrade_is_bought_in_order_within_four_weeks_of_unlocking(year):
    unlocked = {upgrade.key: next(day.day for day in year if day.level >= upgrade.level) for upgrade in HOME}
    bought = {key: day.day for day in year for key in day.bought if key in unlocked}
    waits = {key: bought[key] - unlocked[key] for key in bought}

    assert list(bought) == [upgrade.key for upgrade in HOME], weekly_table(year)
    assert max(waits.values()) <= UPGRADE_WAIT, f"Days from unlocking to buying: {waits}.\n{weekly_table(year)}"


def test_the_greenhouse_is_bought_within_four_weeks_of_unlocking(year):
    unlocked = next(day.day for day in year if day.level >= GREENHOUSE.level)
    bought = next(day.day for day in year if GREENHOUSE.key in day.bought)

    assert bought - unlocked <= UPGRADE_WAIT, weekly_table(year)

def test_the_table_has_a_row_a_week(year):
    table = weekly_table(year).splitlines()

    assert table[0].split() == ["week", "level", "coins", "earned", "owned", "collected", "land", "home", "cottage"]
    assert len(table) == 1 + DAYS // 7


def test_the_big_pieces_are_goals_for_the_second_year_and_every_piece_is_bought_within_two(two_years):
    bought = Counter(key for day in two_years for key in day.bought if key in WANTED)
    first = {key: next(day.day for day in two_years if key in day.bought) for key in bought}

    assert bought == WANTED, weekly_table(two_years)
    assert all(first[ware.key] > DAYS for ware in filter(saved_for, WARES)), first


def test_there_is_something_to_save_for_until_the_last_half_of_the_second_year(two_years):
    last = max(day.day for day in two_years if day.bought)

    assert DAYS * 3 // 2 < last, f"Everything bought by day {last}.\n{weekly_table(two_years)}"


def test_each_vegetable_bed_is_bought_within_sixteen_weeks_of_unlocking_and_the_big_plot_in_the_second_year(two_years):
    unlocked = {bed.key: next(day.day for day in two_years if day.level >= bed.level) for bed in BEDS}
    bought = {key: day.day for day in two_years for key in day.bought if key in unlocked}
    waits = {key: bought[key] - unlocked[key] for key in bought if not saved_for(ITEMS[key])}

    assert set(bought) == set(unlocked), weekly_table(two_years)
    assert max(waits.values()) <= BED_WAIT, f"Days from unlocking to buying: {waits}.\n{weekly_table(two_years)}"
    assert bought["veg_plot_16x16"] > DAYS


def test_each_project_is_claimed_once_in_the_first_year_and_each_seasonal_one_again_in_the_second(two_years):
    claimed = [(day.day, key) for day in two_years for key in day.claimed]
    first_year = Counter(key for day, key in claimed if day <= DAYS)

    assert first_year == dict.fromkeys(PROJECTS, 1), claimed
    assert sorted(key for day, key in claimed if day > DAYS) == sorted(
        key for key, project in PROJECTS.items() if project.season
    ), claimed
