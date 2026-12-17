from datetime import date, timedelta

import pytest
from sqlalchemy import func, select

from app.catalogue.service import get
from app.models import CareLog, CareProfile, LandPlot, Plant, Pot, PotSize, Stage
from app.workshop.models import Bunch
from app.workshop.rack import DRIES, DRY_DAYS
from tests.conftest import DEFAULT_NOW

TODAY = DEFAULT_NOW.date()


@pytest.fixture
async def lavender(session, plant):
    plant.stage = Stage.blooming
    profile = await session.get_one(CareProfile, plant.care_profile_id)
    profile.catalogue_key = "lavender"
    await session.commit()
    return plant


async def bunch(client, pot_id: int) -> int:
    return (await client.post("/api/workshop/gather", json={"source_kind": "pot", "source_id": pot_id})).json()["id"]


async def hang(client, bunch_id: int):
    return await client.post("/api/workshop/rack/hang", json={"bunch_id": bunch_id})


async def make(client, kind: str, drying_ids: list[int]):
    return await client.post("/api/workshop/rack/make", json={"kind": kind, "drying_ids": drying_ids})


async def rack(client):
    return (await client.get("/api/workshop/rack")).json()


async def dried(client, session, set_now, area, count: int) -> list[int]:
    """`count` lavender bunches gathered from as many pots, hung, and dry DRY_DAYS later."""
    ids = []
    for k in range(count):
        pot = Pot(area_id=area.id, x=2 + k, y=0, size=PotSize.M, created_at=DEFAULT_NOW)
        session.add(pot)
        await session.flush()
        profile = await session.scalar(select(CareProfile.id))
        session.add(Plant(pot_id=pot.id, care_profile_id=profile, name="lavender", stage=Stage.blooming))
        await session.commit()
        ids.append((await hang(client, await bunch(client, pot.id))).json()["id"])
    set_now(DEFAULT_NOW + timedelta(days=DRY_DAYS))
    return ids


def test_every_plant_that_dries_is_in_the_catalogue():
    assert all(get(key) is not None for key in DRIES)


async def test_a_plant_that_dries_well_hangs_and_is_dry_after_the_sourced_days(client, set_now, pot, lavender):
    bunch_id = await bunch(client, pot.id)
    assert (await rack(client))["dries"] == [bunch_id]

    hung = await hang(client, bunch_id)
    again = await hang(client, bunch_id)

    assert hung.status_code == 201
    assert hung.json() | {"bunch": None} == {"id": hung.json()["id"], "bunch": None, "hung_on": TODAY.isoformat(),
                                             "ready_on": (TODAY + timedelta(days=DRY_DAYS)).isoformat(),
                                             "days_left": DRY_DAYS, "ready": False}
    assert again.status_code == 409
    view = await rack(client)
    assert view["dries"] == [] and view["dryings"][0]["ready"] is False
    assert (await client.get("/api/workshop")).json()["basket"] == []
    assert (await client.post("/api/workshop/press", json={"bunch_id": bunch_id})).status_code == 409

    set_now(DEFAULT_NOW + timedelta(days=DRY_DAYS))
    assert (await rack(client))["dryings"][0]["ready"] is True


async def test_a_plant_not_on_the_list_and_a_pressed_bunch_do_not_hang(client, session, pot, plant):
    plant.stage = Stage.blooming
    await session.commit()
    basil = await bunch(client, pot.id)

    assert (await rack(client))["dries"] == []
    assert (await hang(client, basil)).status_code == 409
    assert (await hang(client, basil + 1000)).status_code == 404


async def test_a_pressed_bunch_does_not_hang(client, pot, lavender):
    bunch_id = await bunch(client, pot.id)
    await client.post("/api/workshop/press", json={"bunch_id": bunch_id})

    assert (await hang(client, bunch_id)).status_code == 409


async def test_a_meadow_s_wildflowers_dry(client, session, garden):
    session.add(LandPlot(garden_id=garden.id, plot_key="east_meadow", bought_at=DEFAULT_NOW, future="meadow",
                         sown_on=date(2025, 4, 15)))
    await session.commit()
    session.add(Bunch(garden_id=garden.id, source_kind="plot", source_id=1, plant_id=None, name="Wildflowers",
                      gathered_on=TODAY))
    await session.commit()

    bunch_id = await session.scalar(select(Bunch.id))
    assert (await rack(client))["dries"] == [bunch_id]
    assert (await hang(client, bunch_id)).status_code == 201


async def test_a_wreath_takes_three_dry_bunches_and_one_hangs_on_the_door_a_season(client, session, set_now, area, lavender):
    ids = await dried(client, session, set_now, area, 4)

    wreath = await make(client, "wreath", ids[:3])
    second = await make(client, "wreath", [ids[3], *ids[:2]])

    assert wreath.status_code == 201
    assert wreath.json() | {"id": None} == {"id": None, "kind": "wreath", "season": "2025-winter",
                                            "made_on": (TODAY + timedelta(days=DRY_DAYS)).isoformat(),
                                            "flowers": ["lavender"] * 3}
    assert second.status_code == 409
    view = await rack(client)
    assert view["wreath"] == wreath.json() and [d["id"] for d in view["dryings"]] == [ids[3]]
    farm = (await client.get("/api/farm")).json()
    assert farm["door_wreath"] is True and farm["hung_bunches"] == 1

    set_now(DEFAULT_NOW + timedelta(days=60))
    assert (await rack(client))["wreath"] is None
    assert (await client.get("/api/farm")).json()["door_wreath"] is False


async def test_a_hanging_bunch_takes_one_and_another_season_takes_another_wreath(client, session, set_now, area, lavender):
    ids = await dried(client, session, set_now, area, 4)

    tied = await make(client, "bunch", [ids[0]])
    assert tied.status_code == 201 and tied.json()["kind"] == "bunch"
    assert (await make(client, "bunch", [ids[0]])).status_code == 409
    assert (await client.get("/api/farm")).json()["hung_bunches"] == 4

    set_now(DEFAULT_NOW + timedelta(days=60))
    assert (await make(client, "wreath", ids[1:])).json()["season"] == "2026-spring"


async def test_a_bunch_still_drying_cannot_be_made_into_anything(client, pot, lavender):
    drying = (await hang(client, await bunch(client, pot.id))).json()["id"]

    assert (await make(client, "bunch", [drying])).status_code == 409
    assert (await make(client, "bunch", [drying + 1000])).status_code == 404


@pytest.mark.parametrize("body", [{"kind": "wreath", "drying_ids": [1, 2]}, {"kind": "wreath", "drying_ids": [1, 1, 2]},
                                  {"kind": "bunch", "drying_ids": [1, 2]}, {"kind": "swag", "drying_ids": [1]},
                                  {"kind": "bunch", "drying_ids": []}, {"kind": "bunch", "drying_ids": [0]}])
async def test_bad_makings_are_refused(client, garden, body):
    assert (await client.post("/api/workshop/rack/make", json=body)).status_code == 422


async def test_drying_and_making_write_no_care_log(client, session, set_now, area, lavender):
    ids = await dried(client, session, set_now, area, 1)
    await make(client, "bunch", ids)

    assert await session.scalar(select(func.count(CareLog.id))) == 0
