from dataclasses import replace
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select

from app.beds.rules import Start
from app.catalogue import get
from app.garden.climate import typical_means
from app.models import CareLog, Limit, OwnedDecoration, Plant, Quest, Stage, WeatherDay
from app.trials.growth import trial_growth
from app.trials.models import TrialPlanting
from app.trials.stress import Stress, stresses
from app.weather.client import DayWeather
from tests.conftest import DEFAULT_NOW
from tests.test_beds import SPOT, TODAY, bed_of, buy_bed, plant
from tests.test_farm_api import LEVEL_FOUR_XP, give, place, store

SOWN = TODAY - timedelta(days=60)


def days_of(low: float, high: float) -> dict:
    return {SOWN + timedelta(days=n): DayWeather(SOWN + timedelta(days=n), low, high, 0, 5) for n in range(60)}


def grown(low: float, high: float):
    recorded = days_of(low, high)
    return trial_growth(get("okra"), Start(SOWN, None), TODAY, recorded, typical_means(recorded, 40.0), False)


@pytest.fixture
async def bed(client, session, garden) -> OwnedDecoration:
    await give(session, 2000, xp=LEVEL_FOUR_XP)
    bed = await buy_bed(client, session)
    assert (await place(client, bed, SPOT)).status_code == 200
    return bed


async def start(client, bed):
    return await client.put(f"/api/trials/{bed.id}")


async def sow(client, bed, key="okra", x=0, y=0, w=1, h=1, how="sow"):
    return await client.post(
        f"/api/trials/{bed.id}/plantings", json={"catalogue_key": key, "x": x, "y": y, "w": w, "h": h, "start": how}
    )


# Growing on the weather


def test_a_trial_in_a_warm_run_grows_every_day_and_reaches_its_next_stage():
    warm = grown(70, 90)

    assert (warm.days, warm.grown_days) == (60, 60)
    assert warm.stage is Stage.blooming and warm.up_on == SOWN + timedelta(days=round(sum(get("okra").growth.germinate_days) / 2))


def test_a_trial_in_a_cold_run_grows_less_and_is_further_behind():
    warm, cool, cold = grown(70, 90), grown(55, 75), grown(30, 45)

    assert warm.grown_days > cool.grown_days > cold.grown_days == 0
    assert cold.stage is Stage.seedling and warm.stage is not Stage.seedling


def test_a_trial_sown_today_is_not_up_yet_but_seedlings_planted_out_are():
    sown = trial_growth(get("okra"), Start(TODAY, None), TODAY, {}, None, False)
    planted = trial_growth(get("okra"), Start(None, TODAY), TODAY, {}, None, False)

    assert (sown.stage, sown.days, sown.expected) == (None, 0, None) and sown.up_on > TODAY
    assert planted.stage is Stage.seedling and planted.up_on <= TODAY and planted.expected


# Stress on the weather


def test_each_stored_day_past_a_limit_since_the_trial_went_in_is_a_stress_with_its_figure():
    okra = get("okra")
    calm = DayWeather(SOWN, 60, 80, 0, 10)
    recorded = {
        SOWN - timedelta(days=1): replace(calm, day=SOWN - timedelta(days=1), temp_min_f=20),
        SOWN: calm,
        SOWN + timedelta(days=2): replace(calm, day=SOWN + timedelta(days=2), temp_min_f=38.4),
        SOWN + timedelta(days=5): replace(calm, day=SOWN + timedelta(days=5), temp_max_f=108, wind_gust_mph=41),
        SOWN + timedelta(days=6): replace(calm, day=SOWN + timedelta(days=6), temp_min_f=okra.min_temp_f),
        TODAY + timedelta(days=1): replace(calm, day=TODAY + timedelta(days=1), temp_min_f=20),
    }

    assert stresses(okra, SOWN, TODAY, recorded) == [
        Stress(SOWN + timedelta(days=2), Limit.cold, 38.4, okra.min_temp_f),
        Stress(SOWN + timedelta(days=5), Limit.heat, 108, okra.max_temp_f),
        Stress(SOWN + timedelta(days=5), Limit.wind, 41, okra.max_wind_mph),
    ]


def test_a_trial_on_calm_weather_has_no_stress():
    assert stresses(get("okra"), SOWN, TODAY, days_of(60, 85)) == []


# The trial bed


async def test_an_empty_bed_becomes_a_trial_bed_and_back(client, bed):
    assert (await bed_of(client, bed))["trial"] is None

    started = await start(client, bed)
    again = await start(client, bed)
    trial = (await bed_of(client, bed))["trial"]
    ended = await client.delete(f"/api/trials/{bed.id}")

    assert started.status_code == 204 and trial == {"plantings": []}
    assert again.status_code == 409
    assert ended.status_code == 204 and (await bed_of(client, bed))["trial"] is None
    assert (await client.delete(f"/api/trials/{bed.id}")).status_code == 409


async def test_a_bed_with_real_plants_is_not_made_a_trial_bed(client, bed):
    await plant(client, bed, "lettuce")

    refused = await start(client, bed)

    assert refused.status_code == 409 and "trial plants only" in refused.json()["detail"]


async def test_a_trial_bed_takes_no_real_planting_and_a_vegetable_bed_no_trial(client, bed):
    trial_on_veg = await sow(client, bed)
    await start(client, bed)
    real_on_trial = await plant(client, bed, "lettuce")

    assert trial_on_veg.status_code == 409 and trial_on_veg.json() == {"detail": "Only a trial bed takes trial plantings."}
    assert real_on_trial.status_code == 409 and real_on_trial.json() == {"detail": "This is the farm's trial bed, for trial plants only."}


async def test_a_trial_is_any_catalogue_plant_spaced_as_a_bed_spaces_it_and_kept_out_of_the_garden(client, session, bed):
    await start(client, bed)
    plants_before = await session.scalar(select(func.count()).select_from(Plant))

    okra = await sow(client, bed, "okra", how="plant_out")
    kumquat = await sow(client, bed, "kumquat", x=1)
    radishes = await sow(client, bed, "radish", x=2, w=2)
    trial = (await bed_of(client, bed))["trial"]

    assert okra.status_code == kumquat.status_code == radishes.status_code == 204
    assert [(p["catalogue_key"], p["count"], p["name"]) for p in trial["plantings"]] == [
        ("okra", 1, "Okra"), ("kumquat", 1, "Kumquat"), ("radish", 32, "Radish")
    ]
    assert trial["plantings"][0]["planted_out_on"] == TODAY.isoformat() and trial["plantings"][0]["stage"] == "seedling"
    assert trial["plantings"][2]["sown_on"] == TODAY.isoformat() and trial["plantings"][2]["stage"] is None
    assert await session.scalar(select(func.count()).select_from(Plant)) == plants_before
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0
    assert await session.scalar(select(func.count()).select_from(Quest)) == 0
    assert (await bed_of(client, bed))["plantings"] == []


async def test_a_trial_refuses_taken_squares_squares_outside_and_plants_without_growing_times(client, bed):
    await start(client, bed)
    await sow(client, bed, w=2)

    taken = await sow(client, bed, "kale", x=1)
    outside = await sow(client, bed, "kale", x=4)
    unknown = await sow(client, bed, "no-such-plant", x=3)
    squash = await sow(client, bed, "zucchini", x=2, w=2, h=2)

    assert taken.status_code == 409 and taken.json() == {"detail": "Some of those squares are already on trial."}
    assert outside.status_code == 409
    assert unknown.status_code == 422 and "no-such-plant" not in unknown.text
    assert squash.status_code == 409 and "3 x 3" in squash.json()["detail"]
    assert (await sow(client, bed, "kale", x=1, how="later")).status_code == 422
    assert (await client.post(f"/api/trials/{bed.id}/plantings", json={"catalogue_key": "k" * 81, "x": 0, "y": 0, "start": "sow"})).status_code == 422


async def test_a_trial_grows_on_the_gardens_stored_weather(client, session, set_now, garden, bed):
    await start(client, bed)
    await sow(client, bed, how="plant_out")
    later = TODAY + timedelta(days=40)
    session.add_all(
        WeatherDay(garden_id=garden.id, day=TODAY + timedelta(days=n), temp_min_f=30, temp_max_f=44, precip_in=0,
                   wind_gust_mph=5, fetched_at=DEFAULT_NOW)
        for n in range(40)
    )
    await session.commit()
    set_now(datetime(later.year, later.month, later.day, 18, tzinfo=UTC))

    [okra] = (await bed_of(client, bed))["trial"]["plantings"]

    assert (okra["days"], okra["grown_days"], okra["stage"]) == (40, 0, "seedling")
    assert len(okra["stress"]) == 40 and okra["stress"][0] == {
        "on": TODAY.isoformat(), "limit": "cold", "figure": 30, "bound": get("okra").min_temp_f
    }
    assert okra["stressed"] is None


async def test_a_trial_past_its_limit_today_is_stressed_and_stays_in_the_bed(client, session, garden, bed):
    await start(client, bed)
    await sow(client, bed, how="plant_out")
    session.add(WeatherDay(garden_id=garden.id, day=TODAY, temp_min_f=60, temp_max_f=80, precip_in=0,
                           wind_gust_mph=45, fetched_at=DEFAULT_NOW))
    await session.commit()

    [okra] = (await bed_of(client, bed))["trial"]["plantings"]

    assert okra["stressed"] == "wind" and okra["stage"] == "seedling"
    assert [one["limit"] for one in okra["stress"]] == ["wind"]


async def test_a_trial_is_cleared_any_time_and_a_bed_on_trial_is_not_put_away(client, session, bed):
    await start(client, bed)
    await sow(client, bed)
    trial_id = await session.scalar(select(TrialPlanting.id))

    kept = await store(client, bed)
    cleared = await client.delete(f"/api/trials/{bed.id}/plantings/{trial_id}")
    gone = await client.delete(f"/api/trials/{bed.id}/plantings/{trial_id}")

    assert kept.status_code == 409
    assert cleared.status_code == 204 and (await bed_of(client, bed))["trial"] == {"plantings": []}
    assert gone.status_code == 404
    assert (await store(client, bed)).status_code == 200


async def test_the_trial_plant_list_offers_plants_with_growing_times_and_their_spacing(client):
    first = (await client.get("/api/trials/plants")).json()
    found = (await client.get("/api/trials/plants", params={"q": "okr"})).json()

    assert first[0]["key"] == "okra" and len(first) == 12
    assert {row["key"] for row in found} >= {"okra"} and all(row["per_square"] >= 1 for row in found)
    assert (await client.get("/api/trials/plants", params={"q": "x" * 61})).status_code == 422


async def test_trial_routes_refuse_a_bed_that_is_not_the_gardens(client, bed):
    assert (await start(client, OwnedDecoration(id=999_999))).status_code == 404
    assert (await client.put("/api/trials/0")).status_code == 422
