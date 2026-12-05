import pytest

from app.quests.simulate import DAYS, simulate, weekly_table

FIRST_MONTHS = 90
LONGEST_WAIT = 10
SAVINGS_DAYS = 14


@pytest.fixture(scope="module", params=["watered", "soil_wet"])
def year(request):
    return simulate(request.param)


def test_the_simulation_is_deterministic():
    assert simulate("watered") == simulate("watered")
    assert simulate("watered") != simulate("watered", seed=2)


def test_level_two_comes_on_day_two_to_four(year):
    first = next(day.day for day in year if day.level >= 2)

    assert 2 <= first <= 4, f"Level 2 on day {first}.\n{weekly_table(year)}"


def test_something_new_to_buy_every_ten_days_through_the_first_three_months(year):
    buys = [0, *(day.day for day in year[:FIRST_MONTHS] if day.bought), FIRST_MONTHS]
    waits = [(start, end) for start, end in zip(buys, buys[1:]) if end - start > LONGEST_WAIT]

    assert waits == [], f"Nothing bought between days {waits}.\n{weekly_table(year)}"


def test_coins_never_pile_up_beyond_two_weeks_of_income_while_something_is_left_to_buy(year):
    piled = [
        (day.day, day.coins)
        for day in year
        if day.waiting and day.coins > sum(earlier.earned for earlier in year[max(0, day.day - SAVINGS_DAYS) : day.day])
    ]

    assert piled == [], f"Coins piled up on (day, coins) {piled[:5]}.\n{weekly_table(year)}"


def test_the_table_has_a_row_a_week(year):
    table = weekly_table(year).splitlines()

    assert table[0].split() == ["week", "level", "coins", "earned", "owned"] and len(table) == 1 + DAYS // 7
