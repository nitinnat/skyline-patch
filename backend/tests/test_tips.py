import pytest

from app.journal.tips import SYMPTOMS, care_tip
from app.models import CareProfile, Category


def profile(category=Category.leafy_herb, interval=3, light="full_sun", hi=95) -> CareProfile:
    return CareProfile(category=category, water_interval_days=interval, light=light, max_temp_f=hi)


@pytest.mark.parametrize("symptom", SYMPTOMS)
def test_every_symptom_gets_a_tip_naming_the_plant(symptom):
    assert "okra" in care_tip(symptom, "okra", profile(Category.fruiting))


def test_yellow_leaves_on_a_slow_drinker_point_to_too_much_water():
    tip = care_tip("yellow_leaves", "jade", profile(Category.succulent, interval=14))

    assert "staying wet too long" in tip and "every 14 days" in tip


def test_yellow_leaves_on_a_thirsty_plant_point_to_checking_the_soil():
    tip = care_tip("yellow_leaves", "basil", profile(interval=2))

    assert "Feel the soil" in tip and "every 2 days" in tip


def test_drooping_reads_the_watering_interval():
    assert "give it a good drink" in care_tip("drooping", "basil", profile(interval=1))
    assert "too much water" in care_tip("drooping", "snake plant", profile(Category.generic, interval=10))


def test_crispy_edges_read_the_light_and_heat_limit():
    assert "softer light" in care_tip("crispy_edges", "fern", profile(Category.generic, light="shade"))
    assert "above 90°F" in care_tip("crispy_edges", "tomato", profile(Category.fruiting, hi=90))


def test_pests_on_something_eaten_stay_with_plain_water():
    assert "Since you eat the mint" in care_tip("pests", "mint", profile())
    assert "soapy water" in care_tip("pests", "rose", profile(Category.flowering))


def test_tips_never_sound_certain():
    tips = [care_tip(s, "basil", profile(c, i, l)) for s in SYMPTOMS for c in Category for i in (1, 3, 10)
            for l in ("full_sun", "part_sun", "shade", None)]

    assert not any(word in tip.lower() for tip in tips for word in ("dying", "disease", "definitely", "always"))
