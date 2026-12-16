from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import func, select

from app.models import AreaKind, CareLog, LandPlot, Plant, Stage
from app.restoration.natives import NATIVES
from app.workshop.meadow import in_bloom, sprouted_on
from app.workshop.service import PRESS_DAYS
from tests.conftest import DEFAULT_NOW

TODAY = DEFAULT_NOW.date()


@pytest.fixture
async def blooming(session, plant):
    plant.stage = Stage.blooming
    await session.commit()
    return plant


async def gather(client, kind: str, source_id: int):
    return await client.post("/api/workshop/gather", json={"source_kind": kind, "source_id": source_id})


async def care_logs(session) -> int:
    return await session.scalar(select(func.count(CareLog.id)))


def test_a_meadow_sown_in_late_autumn_comes_up_in_march():
    assert sprouted_on(date(2026, 4, 10)) == date(2026, 5, 1)
    assert sprouted_on(date(2026, 10, 25)) == date(2027, 3, 1)
    assert sprouted_on(date(2027, 1, 20)) == date(2027, 3, 1)


def test_a_meadow_is_in_bloom_once_up_in_a_native_s_bloom_months():
    native = NATIVES[0]
    flowering = native.bloom[0]
    resting = next(month for month in range(3, 11) if month not in native.bloom)
    sown = date(2025, 4, 1)

    assert in_bloom(sown, date(2026, flowering, 10), [native])
    assert not in_bloom(sown, date(2026, resting, 10), [native])
    assert not in_bloom(date(2026, flowering, 1), date(2026, flowering, 10), [native])
    assert not in_bloom(sown, date(2026, flowering, 10), [])


async def test_only_a_blooming_plant_can_be_gathered_and_once_a_day(client, session, pot, plant):
    assert (await gather(client, "pot", pot.id)).status_code == 409
    plant.stage = Stage.blooming
    await session.commit()

    first = await gather(client, "pot", pot.id)
    again = await gather(client, "pot", pot.id)

    assert first.status_code == 201
    assert first.json()["name"] == "basil" and first.json()["gathered_on"] == TODAY.isoformat()
    assert first.json()["plant"]["category"] == "leafy_herb"
    assert again.status_code == 409


async def test_the_next_garden_day_brings_another_bunch(client, set_now, pot, blooming):
    assert (await gather(client, "pot", pot.id)).status_code == 201
    set_now(DEFAULT_NOW + timedelta(days=1))
    assert (await gather(client, "pot", pot.id)).status_code == 201


async def test_a_pot_that_is_not_his_is_not_found(client, session, pot, blooming):
    pot.removed_at = DEFAULT_NOW
    await session.commit()

    assert (await gather(client, "pot", pot.id)).status_code == 404
    assert (await gather(client, "pot", pot.id + 1000)).status_code == 404
    assert (await gather(client, "plot", 999999)).status_code == 404


async def test_indoor_blooms_are_not_on_the_farm(client, session, area, pot, blooming):
    area.kind = AreaKind.indoor
    await session.commit()

    assert (await gather(client, "pot", pot.id)).status_code == 409
    assert (await client.get("/api/workshop")).json()["sources"] == []


@pytest.mark.parametrize("body", [{"source_kind": "bed", "source_id": 1}, {"source_kind": "pot", "source_id": 0},
                                  {"source_kind": "pot", "source_id": "x"}, {"bunch_id": 1}])
async def test_bad_gathers_are_refused(client, garden, body):
    assert (await client.post("/api/workshop/gather", json=body)).status_code == 422


async def test_a_blooming_meadow_gives_wildflowers(client, session, garden, set_now):
    region_native = next(native for native in NATIVES if "great_plains" in native.regions)
    month = region_native.bloom[0]
    session.add(LandPlot(garden_id=garden.id, plot_key="east_meadow", bought_at=DEFAULT_NOW, future="meadow",
                         sown_on=date(2025, 4, 15)))
    await session.commit()
    plot_id = await session.scalar(select(LandPlot.id))
    set_now(datetime(2026, month, 15, 18, tzinfo=UTC))

    view = (await client.get("/api/workshop")).json()
    gathered = await gather(client, "plot", plot_id)

    assert view["sources"] == [{"kind": "plot", "id": plot_id, "name": "East Meadow", "plot_key": "east_meadow",
                                "plant": None, "gathered": False}]
    assert gathered.status_code == 201 and gathered.json()["name"] == "Wildflowers"
    assert (await client.get("/api/workshop")).json()["sources"][0]["gathered"] is True


async def test_a_meadow_not_yet_up_cannot_be_gathered(client, session, garden):
    session.add(LandPlot(garden_id=garden.id, plot_key="east_meadow", bought_at=DEFAULT_NOW, future="meadow",
                         sown_on=TODAY))
    await session.commit()

    assert (await gather(client, "plot", await session.scalar(select(LandPlot.id)))).status_code == 409


async def test_pressing_is_ready_on_its_day_in_the_garden_s_timezone(client, session, set_now, pot, blooming):
    bunch = (await gather(client, "pot", pot.id)).json()

    pressed = await client.post("/api/workshop/press", json={"bunch_id": bunch["id"]})
    twice = await client.post("/api/workshop/press", json={"bunch_id": bunch["id"]})

    ready_on = TODAY + timedelta(days=PRESS_DAYS)
    assert pressed.status_code == 201
    assert pressed.json() | {"bunch": None} == {"id": pressed.json()["id"], "bunch": None, "started_on": TODAY.isoformat(),
                                                "ready_on": ready_on.isoformat(), "days_left": PRESS_DAYS,
                                                "ready": False}
    assert twice.status_code == 409
    view = (await client.get("/api/workshop")).json()
    assert view["basket"] == [] and view["pressings"][0]["ready"] is False

    # 05:59 UTC on the ready day is still the evening before in Chicago, 06:00 is the ready day's midnight.
    set_now(datetime(ready_on.year, ready_on.month, ready_on.day, 4, 59, tzinfo=UTC))
    assert (await client.get("/api/workshop")).json()["pressings"][0]["ready"] is False
    set_now(datetime(ready_on.year, ready_on.month, ready_on.day, 6, 0, tzinfo=UTC))
    assert (await client.get("/api/workshop")).json()["pressings"][0] | {"bunch": None} == {
        "id": pressed.json()["id"], "bunch": None, "started_on": TODAY.isoformat(), "ready_on": ready_on.isoformat(),
        "days_left": 0, "ready": True}


async def test_the_basket_keeps_unpressed_bunches_and_another_garden_s_bunch_is_not_found(client, session, pot, blooming):
    bunch = (await gather(client, "pot", pot.id)).json()

    view = (await client.get("/api/workshop")).json()

    assert [b["id"] for b in view["basket"]] == [bunch["id"]]
    assert view["sources"][0] | {"plant": None} == {"kind": "pot", "id": pot.id, "name": "basil", "plot_key": None,
                                                    "plant": None, "gathered": True}
    assert (await client.post("/api/workshop/press", json={"bunch_id": bunch["id"] + 1000})).status_code == 404


async def test_gathering_and_pressing_write_no_care_log_and_change_no_stage(client, session, pot, blooming):
    bunch = (await gather(client, "pot", pot.id)).json()
    await client.post("/api/workshop/press", json={"bunch_id": bunch["id"]})

    assert await care_logs(session) == 0
    assert await session.scalar(select(Plant.stage)) == Stage.blooming


async def pressed(client, session, set_now, pot, days: int = 3) -> list[int]:
    """Gathers and presses a bunch from `pot` on each of `days` garden days, and comes back once they are all dry."""
    ids = []
    for day in range(days):
        set_now(DEFAULT_NOW + timedelta(days=day))
        bunch = (await gather(client, "pot", pot.id)).json()
        ids.append((await client.post("/api/workshop/press", json={"bunch_id": bunch["id"]})).json()["id"])
    set_now(DEFAULT_NOW + timedelta(days=days + PRESS_DAYS))
    return ids


async def test_a_frame_holds_finished_pressings_with_their_gathered_dates_and_goes_to_the_shed(
    client, session, set_now, pot, blooming
):
    ids = await pressed(client, session, set_now, pot)

    made = await client.post("/api/workshop/frames", json={"pressing_ids": ids})

    assert made.status_code == 201
    frame = made.json()
    assert [(flower["name"], flower["gathered_on"]) for flower in frame["flowers"]] == [
        ("basil", (TODAY + timedelta(days=day)).isoformat()) for day in range(3)
    ]
    farm = (await client.get("/api/farm")).json()
    assert [f for f in farm["furniture"] if f["id"] == frame["furniture_id"]] == [
        {"id": frame["furniture_id"], "item_key": "pressed_frame", "interior": None, "x": None, "y": None, "turns": 0}
    ]
    assert next(p for p in farm["pieces"] if p["key"] == "pressed_frame") | {"name": None} == {
        "key": "pressed_frame", "name": None, "price": 0, "level": 0, "spot": "wall", "w": 1, "h": 1, "made": True}
    view = (await client.get("/api/workshop")).json()
    assert view["pressings"] == [] and view["frames"] == [frame]
    assert await care_logs(session) == 0


async def test_a_framed_pressing_cannot_be_framed_again_nor_one_still_drying(client, session, set_now, pot, blooming):
    ids = await pressed(client, session, set_now, pot, days=2)
    assert (await client.post("/api/workshop/frames", json={"pressing_ids": ids[:1]})).status_code == 201

    assert (await client.post("/api/workshop/frames", json={"pressing_ids": ids})).status_code == 409
    bunch = (await gather(client, "pot", pot.id)).json()
    wet = (await client.post("/api/workshop/press", json={"bunch_id": bunch["id"]})).json()["id"]
    assert (await client.post("/api/workshop/frames", json={"pressing_ids": [ids[1], wet]})).status_code == 409
    assert (await client.post("/api/workshop/frames", json={"pressing_ids": [ids[1] + 1000]})).status_code == 404
    assert [p["id"] for p in (await client.get("/api/workshop")).json()["pressings"]] == [ids[1], wet]


@pytest.mark.parametrize("ids", [[], [1, 2, 3, 4], [1, 1], [0], ["x"]])
async def test_bad_frames_are_refused(client, garden, ids):
    assert (await client.post("/api/workshop/frames", json={"pressing_ids": ids})).status_code == 422


async def test_a_frame_cannot_be_bought_and_hangs_on_a_wall(client, session, set_now, pot, blooming):
    ids = await pressed(client, session, set_now, pot, days=1)
    frame = (await client.post("/api/workshop/frames", json={"pressing_ids": ids})).json()

    bought = await client.post("/api/farm/furniture/buy", json={"item_key": "pressed_frame", "request_id": str(uuid4())})
    floor = await client.post(f"/api/farm/furniture/{frame['furniture_id']}/place",
                              json={"interior": "cottage", "x": 3, "y": 3, "turns": 0})
    wall = await client.post(f"/api/farm/furniture/{frame['furniture_id']}/place",
                             json={"interior": "cottage", "x": 0, "y": 4, "turns": 3})

    assert bought.status_code == 404
    assert floor.status_code == 409
    assert wall.status_code == 200 and wall.json()["interior"] == "cottage"
