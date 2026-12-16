from datetime import UTC, date, datetime, timedelta

from sqlalchemy import func, select

from app.beds.rules import Start
from app.catalogue import get
from app.models import CareLog, Limit, Plant, WeatherDay
from app.trials.growth import TrialGrowth, trial_growth
from app.trials.models import TrialPlanting, TrialRecord
from app.trials.stress import stresses
from app.trials.verdict import Breach, Milestone, Verdict, breaches, judge, verdict
from app.weather.client import DayWeather
from tests.conftest import DEFAULT_NOW
from tests.test_beds import TODAY, bed_of
from tests.test_trials import bed, sow, start  # noqa: F401

SOWN = TODAY - timedelta(days=90)
OKRA = get("okra")


def run(low: float, high: float, gust: float = 5, days: int = 90) -> dict[date, DayWeather]:
    return {SOWN + timedelta(days=n): DayWeather(SOWN + timedelta(days=n), low, high, 0, gust) for n in range(days)}


def judged(recorded: dict[date, DayWeather], today: date = TODAY):
    grown = trial_growth(OKRA, Start(SOWN, None), today, recorded, None, False)
    return grown, judge(OKRA, grown, stresses(OKRA, SOWN, today, recorded), today)


def growth(days: int, grown_days: int) -> TrialGrowth:
    return TrialGrowth(None, SOWN, days, grown_days, None)


# The verdict rules


def test_a_trial_on_warm_steady_weather_reaches_harvest_on_time_and_grew_well():
    grown, found = judged(run(70, 88))

    assert grown.harvest_on is not None and grown.harvest_on <= TODAY
    assert found.verdict is Verdict.well
    assert found.reasons[0].startswith("First flowers at ") and found.reasons[1].startswith("Ready to harvest at ")
    assert "typically" in found.reasons[1] and found.reasons[2] == "90 of 90 days warm enough to grow in full"


def test_cold_nights_past_its_limit_make_it_struggle_in_the_cold_and_name_the_figures():
    cold = run(70, 88) | {SOWN + timedelta(days=n): DayWeather(SOWN + timedelta(days=n), 41, 80, 0, 5) for n in (3, 9, 20)}

    found = judged(cold)[1]

    assert found.verdict is Verdict.cold
    assert f"3 nights below its {OKRA.min_temp_f}°F limit, down to 41°F" in found.reasons


def test_the_limit_breached_most_names_the_struggle_and_a_day_or_two_is_not_a_struggle():
    found = [Breach(Limit.cold, 3, 40), Breach(Limit.heat, 5, 101), Breach(Limit.wind, 2, 40)]

    assert verdict(growth(60, 60), found, [], True) is Verdict.heat
    assert verdict(growth(60, 60), [Breach(Limit.wind, 2, 40)], [], True) is Verdict.well
    assert verdict(growth(60, 60), [Breach(Limit.wind, 3, 40)], [], True) is Verdict.wind


def test_a_milestone_well_past_its_typical_days_is_slow_and_one_within_them_is_not():
    late, on_time = Milestone("harvest", 90, (50, 65)), Milestone("harvest", 70, (50, 65))

    assert verdict(growth(90, 60), [], [late], True) is Verdict.slow
    assert verdict(growth(90, 60), [], [on_time], True) is Verdict.well


def test_short_of_a_milestone_a_cool_run_is_slow_and_a_warm_one_unfinished():
    assert verdict(growth(40, 20), [], [], False) is Verdict.slow
    assert verdict(growth(40, 38), [], [], False) is Verdict.unfinished


def test_a_cool_run_above_its_limits_grows_slowly_here():
    cool = run(OKRA.min_temp_f + 2, OKRA.min_temp_f + 14)

    grown, found = judged(cool)

    assert found.verdict is Verdict.slow and grown.grown_days < grown.days
    assert not any("below its" in reason for reason in found.reasons)


def test_breaches_gather_its_stress_days_by_limit_with_the_furthest_figure():
    recorded = run(30, 120, 80, days=10) | {SOWN + timedelta(days=3): DayWeather(SOWN + timedelta(days=3), 21, 126, 0, 90)}

    found = breaches(stresses(OKRA, SOWN, SOWN + timedelta(days=9), recorded))

    assert found == [Breach(Limit.cold, 10, 21), Breach(Limit.heat, 10, 126), Breach(Limit.wind, 10, 90)]


# Ending a trial


async def test_ending_a_trial_keeps_its_record_as_the_farms_and_changes_nothing_of_the_garden(
    client, session, set_now, garden, bed  # noqa: F811
):
    await start(client, bed)
    await sow(client, bed)
    session.add_all(
        WeatherDay(garden_id=garden.id, day=TODAY + timedelta(days=n), temp_min_f=72, temp_max_f=88, precip_in=0,
                   wind_gust_mph=5, fetched_at=DEFAULT_NOW)
        for n in range(90)
    )
    await session.commit()
    later = TODAY + timedelta(days=90)
    set_now(datetime(later.year, later.month, later.day, 18, tzinfo=UTC))
    [okra] = (await bed_of(client, bed))["trial"]["plantings"]
    plants = await session.scalar(select(func.count()).select_from(Plant))

    ended = await client.post(f"/api/trials/{bed.id}/plantings/{okra['id']}/end")
    again = await client.post(f"/api/trials/{bed.id}/plantings/{okra['id']}/end")
    [record] = (await client.get("/api/trials/records")).json()

    assert okra["verdict"] == "well" and okra["reasons"]
    assert ended.status_code == 204 and again.status_code == 404
    assert (await bed_of(client, bed))["trial"] == {"plantings": []}
    assert record["name"] == "Okra" and record["verdict"] == "well" and record["reasons"] == okra["reasons"]
    assert (record["sown_on"], record["ended_on"]) == (TODAY.isoformat(), later.isoformat())
    assert record["look"] is not None
    assert await session.scalar(select(func.count()).select_from(Plant)) == plants
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0


async def test_a_trial_ended_early_is_kept_unfinished_and_young_ones_show_no_verdict(client, session, bed):  # noqa: F811
    await start(client, bed)
    await sow(client, bed)
    [okra] = (await bed_of(client, bed))["trial"]["plantings"]
    trial_id = await session.scalar(select(TrialPlanting.id))

    ended = await client.post(f"/api/trials/{bed.id}/plantings/{trial_id}/end")

    assert (okra["verdict"], okra["reasons"]) == (None, [])
    assert ended.status_code == 204
    assert (await session.scalar(select(TrialRecord.verdict))) == "unfinished"


async def test_ending_refuses_another_beds_trial_and_records_are_the_gardens_only(client, session, bed):  # noqa: F811
    await start(client, bed)
    await sow(client, bed)
    trial_id = await session.scalar(select(TrialPlanting.id))

    assert (await client.post(f"/api/trials/999999/plantings/{trial_id}/end")).status_code == 404
    assert (await client.post(f"/api/trials/{bed.id}/plantings/0/end")).status_code == 422
    assert (await client.get("/api/trials/records")).json() == []
