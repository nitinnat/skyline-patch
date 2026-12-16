from datetime import UTC, date, datetime
from urllib.parse import urlparse

import pytest
from sqlalchemy import select

from app.models import LandPlot
from app.restoration.forms import FORMS
from app.restoration.natives import NATIVES, REGIONS, mix_for, region_at, region_key
from tests.conftest import DEFAULT_NOW

PLAINS = REGIONS["great_plains"]
SOWING = next(month for month in range(1, 13) if month in PLAINS.sow)
RESTING = next(month for month in range(1, 13) if month not in PLAINS.sow)


def in_month(month: int) -> datetime:
    return datetime(2026, month, 15, 18, 0, tzinfo=UTC)


@pytest.fixture
async def meadow_land(session, garden):
    session.add(LandPlot(garden_id=garden.id, plot_key="east_meadow", bought_at=DEFAULT_NOW))
    await session.commit()


async def plot_row(session) -> tuple[str | None, date | None]:
    row = (await session.execute(select(LandPlot.future, LandPlot.sown_on))).one()
    return row.future, row.sown_on


@pytest.mark.parametrize(
    ("latitude", "longitude", "region"),
    [
        (44.0, -71.0, "northeast"),
        (33.0, -84.0, "southeast"),
        (37.5, -77.5, "southeast"),
        (42.0, -88.0, "midwest"),
        (40.0, -100.0, "great_plains"),
        (40.0, -106.0, "mountain_west"),
        (33.5, -112.0, "southwest"),
        (36.2, -115.1, "southwest"),
        (46.0, -122.0, "pacific_northwest"),
        (37.0, -120.0, "california"),
        (33.0, -117.2, "california"),
        (21.3, -157.8, None),
        (61.2, -149.9, None),
        (51.5, -0.1, None),
    ],
)
def test_a_garden_falls_in_one_broad_region_or_none(latitude, longitude, region):
    assert region_key(latitude, longitude) == region


def test_every_region_has_a_mix_a_sowing_window_and_a_source():
    for region in REGIONS.values():
        assert len(mix_for(region)) >= 4, region.key
        assert region.sow and all(1 <= month <= 12 for month in region.sow)
        assert urlparse(region.source).scheme == "https" and region.summary


def test_every_native_is_sourced_and_blooms_in_real_months():
    assert len({native.symbol for native in NATIVES}) == len(NATIVES)
    for native in NATIVES:
        assert urlparse(native.source).scheme == "https", native.symbol
        assert native.bloom and all(1 <= month <= 12 for month in native.bloom)
        assert native.regions and set(native.regions) <= set(REGIONS)


def test_every_native_is_drawn_by_an_authored_model():
    assert set(FORMS) == {native.symbol for native in NATIVES}


def test_outside_the_lower_48_there_is_no_mix():
    assert region_at(21.3, -157.8) is None and mix_for(None) == []


async def test_the_view_gives_his_region_mix_and_owned_plots(client, garden, meadow_land, set_now):
    set_now(in_month(SOWING))
    response = await client.get("/api/restoration")
    assert response.status_code == 200
    body = response.json()
    assert body["region"]["key"] == "great_plains"
    assert {native["symbol"] for native in body["natives"]} == {native.symbol for native in mix_for(PLAINS)}
    assert all(native["form"] == FORMS[native["symbol"]] for native in body["natives"])
    assert body["sow_now"] is True
    assert body["plots"] == [{"plot_key": "east_meadow", "future": None, "sown_on": None}]


async def test_choosing_and_sowing_a_meadow(client, session, garden, meadow_land, set_now):
    set_now(in_month(SOWING))
    chosen = await client.put("/api/restoration/east_meadow", json={"future": "meadow"})
    assert chosen.json() == {"plot_key": "east_meadow", "future": "meadow", "sown_on": None}
    sown = await client.post("/api/restoration/east_meadow/sow")
    assert sown.status_code == 200
    assert await plot_row(session) == ("meadow", date(2026, SOWING, 15))
    again = await client.post("/api/restoration/east_meadow/sow")
    assert again.status_code == 409


async def test_sowing_waits_for_the_real_window(client, session, garden, meadow_land, set_now):
    set_now(in_month(RESTING))
    await client.put("/api/restoration/east_meadow", json={"future": "meadow"})
    assert (await client.get("/api/restoration")).json()["sow_now"] is False
    response = await client.post("/api/restoration/east_meadow/sow")
    assert response.status_code == 409
    assert await plot_row(session) == ("meadow", None)


async def test_leaving_it_as_grass_clears_the_sowing(client, session, garden, meadow_land, set_now):
    set_now(in_month(SOWING))
    await client.put("/api/restoration/east_meadow", json={"future": "meadow"})
    await client.post("/api/restoration/east_meadow/sow")
    response = await client.put("/api/restoration/east_meadow", json={"future": None})
    assert response.status_code == 200
    assert await plot_row(session) == (None, None)


async def test_sowing_needs_a_meadow_chosen(client, garden, meadow_land, set_now):
    set_now(in_month(SOWING))
    assert (await client.post("/api/restoration/east_meadow/sow")).status_code == 409


async def test_land_not_bought_or_unknown_is_refused(client, garden):
    assert (await client.put("/api/restoration/east_meadow", json={"future": "meadow"})).status_code == 409
    assert (await client.put("/api/restoration/the_moon", json={"future": "meadow"})).status_code == 404
    assert (await client.post("/api/restoration/east_meadow/sow")).status_code == 409


async def test_an_unknown_future_is_bad_input(client, garden, meadow_land):
    assert (await client.put("/api/restoration/east_meadow", json={"future": "car_park"})).status_code == 422
    assert (await client.put("/api/restoration/east_meadow", json={})).status_code == 422
