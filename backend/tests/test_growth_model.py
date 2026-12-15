from datetime import date, timedelta

from app.catalogue.schemas import Growth
from app.garden.climate import Usual, typical_means
from app.garden.growth_model import (
    Footing,
    Outlook,
    expected_footing,
    expected_line,
    growth_rate,
    outlook,
    season,
)
from app.models import Stage
from app.weather.client import DayWeather

SOURCE = ["https://extension.example.edu/okra"]
OKRA = Growth(life="annual", germinate_days=(6, 12), flower_days=(50, 60), harvest_days=(56, 64),
              harvest_window_days=(50, 70), sources=SOURCE)
TOMATO = Growth(life="annual", germinate_days=(5, 11), transplant_days=(42, 56), flower_days=(70, 90),
                harvest_days=(100, 120), harvest_window_days=(56, 84), sources=SOURCE)
LEMON = Growth(life="perennial", flower_months=[2, 3, 4], harvest_months=[11, 12, 1, 2], sources=SOURCE)
PEPPER = Growth(life="annual", germinate_days=(8, 14), transplant_days=(49, 63), flower_days=(80, 100),
                harvest_days=(110, 130), harvest_window_days=(60, 90), sources=SOURCE)
SOWN = date(2026, 5, 1)
LIMIT = 55
LATITUDE = 40.0


def day(mean: float, on: date = SOWN) -> DayWeather:
    return DayWeather(day=on, temp_min_f=mean - 10, temp_max_f=mean + 10, precip_in=0, wind_gust_mph=5)


def spell(start: date, days: int, mean: float) -> dict[date, DayWeather]:
    return {(on := start + timedelta(days=n)): day(mean, on) for n in range(days)}


def okra(today: date, temps=None, stage=Stage.seedling, since=SOWN, typical=None) -> Outlook | None:
    return outlook(OKRA, stage, since, today, temps or {}, LIMIT, typical=typical)


def test_a_seedling_okra_flowers_and_fruits_on_its_catalogue_days():
    # Confirmed a seedling on May 1, so about 9 days from sowing: flowers at 55 days, first pods at 60.
    assert okra(date(2026, 5, 10)) == Outlook(Stage.seedling, date(2026, 6, 16), date(2026, 6, 21), date(2026, 8, 20))


def test_a_cool_spell_slows_growth():
    # Ten days at a mean 10F above its cold limit grow half a day each, so everything comes five days later.
    cool = spell(SOWN, 10, LIMIT + 10)

    found = okra(date(2026, 5, 20), cool)

    assert (found.flowers_on, found.harvest_on) == (date(2026, 6, 21), date(2026, 6, 26))


def test_days_at_or_below_the_cold_limit_do_not_count_and_warm_days_count_fully():
    assert growth_rate(day(LIMIT - 5), LIMIT) == 0
    assert growth_rate(day(LIMIT + 10), LIMIT) == 0.5
    assert growth_rate(day(LIMIT + 35), LIMIT) == growth_rate(None, LIMIT) == 1


def test_the_expected_stage_reaches_blooming_once_flowers_are_due():
    assert okra(date(2026, 6, 15)).stage is Stage.seedling
    assert okra(date(2026, 6, 16)).stage is Stage.blooming


def test_a_tomato_is_expected_to_grow_on_after_its_transplant_age():
    # Seedling at 8 days, transplant-ready at 49, flowers at 80, first fruit at 110, picking for 70 days.
    assert outlook(TOMATO, Stage.seedling, SOWN, date(2026, 6, 10), {}, 50).stage is Stage.seedling
    assert outlook(TOMATO, Stage.seedling, SOWN, date(2026, 6, 11), {}, 50) == Outlook(
        Stage.growing, date(2026, 7, 12), date(2026, 8, 11), date(2026, 10, 20)
    )


def test_a_confirmed_stage_is_never_expected_to_go_back():
    assert outlook(TOMATO, Stage.blooming, SOWN, SOWN, {}, 50).stage is Stage.blooming


def test_a_plant_confirmed_in_bloom_counts_its_fruit_from_that_day():
    found = okra(date(2026, 7, 2), stage=Stage.blooming, since=date(2026, 7, 1))

    assert (found.flowers_on, found.harvest_on) == (date(2026, 7, 1), date(2026, 7, 6))


def test_no_timing_or_a_dormant_plant_has_no_outlook():
    unknown = Growth(life="annual", sources=SOURCE)

    assert outlook(None, Stage.seedling, SOWN, SOWN, {}, LIMIT) is None
    assert outlook(unknown, Stage.seedling, SOWN, SOWN, {}, LIMIT) is None
    assert okra(SOWN, stage=Stage.dormant) is None


def test_a_lemon_follows_its_seasons():
    found = outlook(LEMON, Stage.growing, SOWN, date(2026, 3, 10), {}, 40)

    assert found == Outlook(Stage.blooming, date(2026, 2, 1), date(2026, 11, 1), date(2027, 2, 28), seasonal=True)


def test_south_of_the_equator_the_seasons_turn_half_a_year():
    found = outlook(LEMON, Stage.growing, SOWN, date(2026, 3, 10), {}, 40, south=True)

    assert found == Outlook(Stage.growing, date(2026, 8, 1), date(2026, 5, 1), date(2026, 8, 31), seasonal=True)


def test_a_young_tree_has_no_season_yet():
    assert outlook(LEMON, Stage.seedling, SOWN, date(2026, 3, 10), {}, 40) is None


def test_season_picks_the_run_under_way_else_the_next_and_nothing_all_year():
    assert season([11, 12, 1, 2], date(2026, 1, 20)) == (date(2025, 11, 1), date(2026, 2, 28))
    assert season([6, 7], date(2026, 8, 1)) == (date(2027, 6, 1), date(2027, 7, 31))
    assert season([3, 4, 9, 10], date(2026, 5, 1)) == (date(2026, 9, 1), date(2026, 10, 31))
    assert season(list(range(1, 13)), date(2026, 5, 1)) is None


def test_the_expected_line_names_the_next_milestone_gently():
    found = okra(date(2026, 5, 10))
    flowering = Growth(life="annual", germinate_days=(6, 12), flower_days=(50, 60), sources=SOURCE)

    assert expected_line(found, Stage.seedling, True, date(2026, 5, 10)) == "first fruit around June 21"
    assert expected_line(
        outlook(flowering, Stage.seedling, SOWN, SOWN, {}, LIMIT), Stage.seedling, False, SOWN
    ) == "first flowers around June 16"
    assert expected_line(found, Stage.blooming, False, date(2026, 6, 17)) == "first harvest around June 21"
    assert expected_line(found, Stage.blooming, True, date(2026, 7, 1)) == "picking time, until around August 20"
    assert expected_line(found, Stage.blooming, True, date(2026, 8, 21)) is None


def test_a_plant_that_fruits_all_year_says_so():
    year_round = Growth(life="perennial", flower_months=[2, 3], harvest_months=list(range(1, 13)), sources=SOURCE)
    found = outlook(year_round, Stage.growing, SOWN, date(2026, 5, 10), {}, 40)

    assert (found.stage, found.harvest_on, found.all_year) == (Stage.blooming, None, True)
    assert expected_line(found, Stage.growing, True, date(2026, 5, 10)) == "fruit through the year"


def test_a_date_in_a_later_year_names_the_year():
    tree = Growth(life="perennial", germinate_days=(20, 40), harvest_days=(730, 1095), sources=SOURCE)

    # 30 days from sowing as a seedling, so about 883 more days to its first fruit.
    assert expected_line(outlook(tree, Stage.seedling, SOWN, SOWN, {}, 40), Stage.seedling, True, SOWN) == (
        "first fruit around September 30, 2028"
    )


def test_a_seasonal_line_names_the_month_and_a_later_year_as_the_other_lines_do():
    found = outlook(LEMON, Stage.growing, SOWN, date(2026, 3, 10), {}, 40)
    assert expected_line(found, Stage.blooming, True, date(2026, 3, 10)) == "fruit around November"

    found = outlook(LEMON, Stage.growing, SOWN, date(2026, 12, 10), {}, 40)
    assert expected_line(found, Stage.blooming, True, date(2026, 12, 10)) == "picking time, until around February 2027"


def test_a_pepper_in_a_cold_december_is_not_promised_fruit_before_the_spring_warmth():
    # Potted on as a growing plant on December 1, with 64 growing days to go and a month of 45F days behind it.
    potted, today = date(2026, 12, 1), date(2026, 12, 11)
    cold = spell(date(2026, 11, 11), 34, 45)

    as_if_every_day_grew = outlook(PEPPER, Stage.growing, potted, today, {}, 50)
    found = outlook(PEPPER, Stage.growing, potted, today, cold, 50, typical=typical_means(cold, LATITUDE))

    assert as_if_every_day_grew.harvest_on == date(2027, 2, 3)
    assert found.harvest_on > date(2027, 5, 1)
    assert expected_line(found, Stage.growing, True, today) == f"first fruit around {found.harvest_on:%B} 2027"
    assert expected_footing(found, Stage.growing, today) is Footing.seasons


def test_a_summer_estimate_is_the_same_with_typical_weather_as_without():
    sown, today = date(2026, 6, 15), date(2026, 6, 18)
    warm = spell(date(2026, 5, 16), 34, 78)

    found = outlook(OKRA, Stage.seedling, sown, today, warm, 50, typical=typical_means(warm, LATITUDE))

    assert found == outlook(OKRA, Stage.seedling, sown, today, {}, 50)
    assert expected_line(found, Stage.seedling, True, today) == "first fruit around August 5"
    assert expected_footing(found, Stage.seedling, today) is Footing.times


def slow_for(days: int, recorded: bool, mean: float = LIMIT + 10):
    """Typical weather that is too cool for a full day's growth for the first `days` after sowing."""
    return lambda on: Usual(mean if (on - SOWN).days < days else LIMIT + 30, recorded)


def test_a_date_is_named_to_the_day_until_it_waits_out_more_than_two_weeks_of_slow_typical_weather():
    # Fourteen half days put the okra's first pods seven days back, from June 21 to June 28.
    at_the_limit = okra(SOWN, typical=slow_for(14, recorded=True))
    past_it = okra(SOWN, typical=slow_for(15, recorded=True))

    assert (at_the_limit.harvest_on, at_the_limit.rough_from) == (date(2026, 6, 28), None)
    assert expected_line(at_the_limit, Stage.seedling, True, SOWN) == "first fruit around June 28"
    assert (past_it.harvest_on, past_it.rough_from, past_it.guess_from) == (date(2026, 6, 29), date(2026, 6, 24), None)
    assert expected_line(past_it, Stage.seedling, True, SOWN) == "first fruit around late June"
    assert expected_footing(past_it, Stage.seedling, SOWN) is Footing.records


def test_slow_days_the_garden_has_weather_for_do_not_blur_the_date():
    found = okra(SOWN, spell(SOWN, 30, LIMIT + 10), typical=slow_for(44, recorded=True))

    assert (found.harvest_on, found.rough_from) == (date(2026, 7, 13), None)


def test_a_date_that_leans_on_the_seasons_for_the_latitude_names_only_its_month():
    found = okra(SOWN, typical=slow_for(15, recorded=False))

    assert found.guess_from == date(2026, 6, 24)
    assert expected_line(found, Stage.seedling, True, SOWN) == "first fruit around June"
    assert expected_line(found, Stage.seedling, True, date(2025, 12, 1)) == "first fruit around June 2026"
    assert expected_footing(found, Stage.seedling, SOWN) is Footing.seasons


def test_a_plant_the_guessed_seasons_hold_back_for_over_a_year_has_stalled_and_gets_no_date():
    found = okra(SOWN, typical=slow_for(4000, recorded=False, mean=LIMIT + 1))

    assert (found.flowers_on, found.harvest_on, found.harvest_until, found.stalled) == (None, None, None, True)
    assert expected_line(found, Stage.seedling, True, SOWN) is None
    assert expected_footing(found, Stage.seedling, SOWN) is Footing.stalled


def test_the_garden_s_own_records_never_stall_a_plant_and_a_slow_tree_has_not_stalled():
    tree = Growth(life="perennial", germinate_days=(20, 40), harvest_days=(730, 1095), sources=SOURCE)
    recorded = okra(SOWN, typical=slow_for(4000, recorded=True, mean=LIMIT + 1))
    slow_tree = outlook(tree, Stage.seedling, SOWN, SOWN, {}, 40, typical=slow_for(100, recorded=False, mean=50))

    assert (recorded.harvest_on.year, recorded.stalled) == (2029, False)
    assert expected_line(slow_tree, Stage.seedling, True, SOWN) == "first fruit around November 2028"


def test_an_outlook_with_nothing_to_say_has_no_footing_and_a_usual_one_rests_on_growing_times():
    found = okra(date(2026, 5, 10))

    assert expected_footing(found, Stage.seedling, date(2026, 5, 10)) is Footing.times
    assert expected_footing(found, Stage.blooming, date(2026, 8, 21)) is None
