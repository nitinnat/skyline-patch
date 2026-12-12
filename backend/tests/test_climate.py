from datetime import date, timedelta

import pytest

from app.garden.climate import normal_f, typical_means
from app.weather.client import DayWeather

LATITUDE = 40.0


def spell(start: date, days: int, mean: float) -> dict[date, DayWeather]:
    return {
        (on := start + timedelta(days=n)): DayWeather(on, mean - 10, mean + 10, 0, 5) for n in range(days)
    }


def test_the_normal_is_coldest_in_january_in_the_north_and_in_july_in_the_south():
    january, july = date(2026, 1, 20), date(2026, 7, 21)

    assert normal_f(40, january) < 40 < 65 < normal_f(40, july)
    assert normal_f(-40, january) == pytest.approx(normal_f(40, july), abs=0.5)
    assert normal_f(0, january) == pytest.approx(normal_f(0, july))
    assert normal_f(60, january) < normal_f(40, january) < normal_f(20, january)


def test_typical_weather_is_the_normal_moved_by_how_the_garden_has_run_against_it():
    december = spell(date(2026, 11, 11), 34, 45)
    typical = typical_means(december, LATITUDE)
    warmer_than_normal = 45 - sum(normal_f(LATITUDE, day) for day in december) / len(december)

    assert typical(date(2027, 4, 15)) == pytest.approx(normal_f(LATITUDE, date(2027, 4, 15)) + warmer_than_normal)
    assert typical(date(2027, 1, 20)) < 45 < typical(date(2027, 7, 21))


def test_the_gardens_own_record_of_the_same_weeks_comes_before_the_normal():
    records = spell(date(2026, 2, 1), 28, 72) | spell(date(2026, 11, 11), 34, 45)
    typical = typical_means(records, LATITUDE)

    assert typical(date(2027, 2, 14)) == pytest.approx(72)
    assert typical(date(2026, 12, 15)) == pytest.approx(45)
    assert typical(date(2027, 2, 14)) > typical_means(spell(date(2026, 11, 11), 34, 45), LATITUDE)(date(2027, 2, 14))
