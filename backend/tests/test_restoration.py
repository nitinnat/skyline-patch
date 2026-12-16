from dataclasses import replace
from datetime import UTC, date, datetime
from urllib.parse import urlparse

import pytest
from sqlalchemy import select

from app.farm.layout import PATH_Y, POND, build_layout, can_place
from app.models import LandPlot, OwnedDecoration
from app.restoration.forms import FORMS
from app.restoration.natives import NATIVES, POND_EDGE, REGIONS, mix_for, region_at, region_key
from app.restoration.shrubs import SHRUBS, shrubs_for
from app.restoration.trail import trail_fault, walked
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


@pytest.mark.parametrize("natives", [NATIVES, POND_EDGE])
def test_every_native_is_sourced_and_blooms_in_real_months(natives):
    assert len({native.symbol for native in natives}) == len(natives)
    for native in natives:
        assert urlparse(native.source).scheme == "https", native.symbol
        assert native.bloom and all(1 <= month <= 12 for month in native.bloom)
        assert native.regions and set(native.regions) <= set(REGIONS)


def test_every_region_has_plants_for_a_pond_edge():
    for region in REGIONS.values():
        assert len(mix_for(region, pond=True)) >= 4, region.key


def test_every_native_is_drawn_by_an_authored_model():
    assert set(FORMS) == {native.symbol for native in NATIVES + POND_EDGE}


def test_outside_the_lower_48_there_is_no_mix():
    assert region_at(21.3, -157.8) is None and mix_for(None) == [] and shrubs_for(None) == []


def test_every_shrub_is_sourced_with_real_flowering_and_fruiting_months():
    assert len({shrub.symbol for shrub in SHRUBS}) == len(SHRUBS)
    for shrub in SHRUBS:
        assert shrub.sources[0] == f"https://www.wildflower.org/plants/result.php?id_plant={shrub.symbol}"
        assert all(urlparse(source).scheme == "https" for source in shrub.sources), shrub.symbol
        assert shrub.bloom and all(1 <= month <= 12 for month in shrub.bloom + shrub.fruit), shrub.symbol
        assert shrub.fruit and shrub.colours and shrub.fruit_colour
        assert shrub.regions and set(shrub.regions) <= set(REGIONS)
        assert not (shrub.evergreen and shrub.autumn)


def test_every_region_has_natives_for_a_woodland_edge_with_small_trees_and_shrubs():
    for region in REGIONS.values():
        forms = {shrub.form for shrub in shrubs_for(region)}
        assert len(shrubs_for(region)) >= 4, region.key
        assert forms & {"serviceberry", "dogwood", "redbud"} and forms - {"serviceberry", "dogwood", "redbud"}, region.key


async def test_the_view_gives_his_region_mix_and_owned_plots(client, garden, meadow_land, set_now):
    set_now(in_month(SOWING))
    response = await client.get("/api/restoration")
    assert response.status_code == 200
    body = response.json()
    assert body["region"]["key"] == "great_plains"
    assert {native["symbol"] for native in body["natives"]} == {native.symbol for native in mix_for(PLAINS)}
    assert all(native["form"] == FORMS[native["symbol"]] for native in body["natives"])
    assert {native["symbol"] for native in body["pond_edge"]} == {native.symbol for native in mix_for(PLAINS, pond=True)}
    assert {shrub["symbol"] for shrub in body["shrubs"]} == {shrub.symbol for shrub in shrubs_for(PLAINS)}
    assert all(shrub["sources"] and shrub["fruit"] and "regions" not in shrub for shrub in body["shrubs"])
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


async def test_any_plot_can_become_a_woodland_edge_in_place_of_its_meadow(
    client, session, garden, meadow_land, brook_land, set_now
):
    set_now(in_month(SOWING))
    await client.put("/api/restoration/east_meadow", json={"future": "meadow"})
    await client.post("/api/restoration/east_meadow/sow")
    chosen = await client.put("/api/restoration/east_meadow", json={"future": "woodland"})
    assert chosen.json() == {"plot_key": "east_meadow", "future": "woodland", "sown_on": None}
    assert (await client.post("/api/restoration/east_meadow/sow")).status_code == 409
    assert (await client.put("/api/restoration/brook_clearing", json={"future": "woodland"})).status_code == 200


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


MEADOW = build_layout([], {"east_meadow"})
EAST = MEADOW.land["east_meadow"].rect


def across(y: int, length: int = 4) -> list[tuple[int, int]]:
    return [(EAST.x + 1 + k, y) for k in range(length)]


def test_a_trail_runs_tile_by_tile_over_the_meadow_grass():
    assert trail_fault(MEADOW, "east_meadow", across(12), set(), set()) is None
    assert trail_fault(MEADOW, "east_meadow", across(12, 1), set(), set())
    assert trail_fault(MEADOW, "east_meadow", [(EAST.x + 1, 12), (EAST.x + 3, 12)], set(), set())
    assert trail_fault(MEADOW, "east_meadow", [*across(12, 3), (EAST.x + 2, 12)], set(), set())
    assert trail_fault(MEADOW, "east_meadow", [(EAST.x - 1, 12), (EAST.x, 12)], set(), set())
    assert trail_fault(MEADOW, "east_meadow", across(12), {(EAST.x + 2, 12)}, set())


def test_its_bench_never_cuts_off_a_door_a_gate_or_the_path():
    # A lane of grass into the meadow along the path's row leads to a path tile at its end, and open grass crosses the
    # meadow lower down. A bench anywhere in the lane would shut that path tile off; one in the open grass is fine.
    lane = {(EAST.x + k, PATH_Y) for k in range(4)}
    rows = [
        "".join(
            ("p" if (x, y) == (EAST.x + 4, PATH_Y) else "g" if (x, y) in lane or y >= 12 else "t")
            if x >= EAST.x and EAST.y <= y < EAST.y + EAST.h
            else tile
            for x, tile in enumerate(row)
        )
        for y, row in enumerate(MEADOW.rows)
    ]
    walled = replace(MEADOW, rows=tuple(rows))
    assert trail_fault(walled, "east_meadow", across(PATH_Y, 2), set(), set()) == (
        "The bench there would cut off a door, a gate or the path."
    )
    assert trail_fault(walled, "east_meadow", across(12), set(), set()) is None
    hedged = {(EAST.x, PATH_Y, "edge_w")}
    assert trail_fault(walled, "east_meadow", across(PATH_Y, 2), set(), hedged) is None


def test_nothing_is_placed_on_a_trail():
    laid = build_layout([], {"east_meadow"}, trails={"east_meadow": [[1, 12 - EAST.y], [2, 12 - EAST.y]]})
    assert laid.land["east_meadow"].trail == ((EAST.x + 1, 12), (EAST.x + 2, 12))
    assert not can_place(laid, EAST.x + 2, 12, set())
    assert can_place(laid, EAST.x + 3, 12, set())


async def sown_meadow(client, set_now):
    set_now(in_month(SOWING))
    await client.put("/api/restoration/east_meadow", json={"future": "meadow"})
    await client.post("/api/restoration/east_meadow/sow")


async def test_mowing_a_trail_through_a_sown_meadow(client, session, garden, meadow_land, set_now):
    await sown_meadow(client, set_now)
    east = next(land for land in (await client.get("/api/farm")).json()["land"] if land["key"] == "east_meadow")
    x, y = east["rect"]["x"], 12
    tiles = [[x + 1, y], [x + 2, y], [x + 2, y + 1]]
    response = await client.put("/api/restoration/east_meadow/trail", json={"tiles": tiles})
    assert response.status_code == 200
    corner = east["rect"]["y"]
    assert (await session.scalar(select(LandPlot.trail))) == [[1, y - corner], [2, y - corner], [2, y + 1 - corner]]
    east = next(land for land in (await client.get("/api/farm")).json()["land"] if land["key"] == "east_meadow")
    assert east["trail"] == tiles
    shrub = await client.post("/api/farm/landscape", json={"kind": "box_shrub", "spots": [{"x": x + 2, "y": y, "layer": "plant"}]})
    assert shrub.json()["detail"] == "That can't go there."
    assert (await client.put("/api/restoration/east_meadow/trail", json={"tiles": []})).status_code == 200
    assert (await session.scalar(select(LandPlot.trail))) is None


async def test_a_trail_waits_for_the_meadow_to_be_sown(client, garden, meadow_land, set_now):
    set_now(in_month(SOWING))
    await client.put("/api/restoration/east_meadow", json={"future": "meadow"})
    response = await client.put("/api/restoration/east_meadow/trail", json={"tiles": [[60, 12], [61, 12]]})
    assert response.status_code == 409


async def test_a_broken_trail_is_refused(client, session, garden, meadow_land, set_now):
    await sown_meadow(client, set_now)
    response = await client.put("/api/restoration/east_meadow/trail", json={"tiles": [[0, 0], [5, 5]]})
    assert response.status_code == 409
    assert (await session.scalar(select(LandPlot.trail))) is None


async def test_bad_trail_input_is_refused(client, garden, meadow_land, set_now):
    await sown_meadow(client, set_now)
    assert (await client.put("/api/restoration/east_meadow/trail", json={"tiles": [["a", 1]]})).status_code == 422
    assert (await client.put("/api/restoration/east_meadow/trail", json={"tiles": [[1, 1]] * 601})).status_code == 422
    assert (await client.put("/api/restoration/east_meadow/trail", json={})).status_code == 422


async def test_leaving_it_as_grass_lets_the_trail_grow_back(client, session, garden, meadow_land, set_now):
    await sown_meadow(client, set_now)
    x = next(land for land in (await client.get("/api/farm")).json()["land"] if land["key"] == "east_meadow")["rect"]["x"]
    await client.put("/api/restoration/east_meadow/trail", json={"tiles": [[x + 1, 12], [x + 2, 12]]})
    await client.put("/api/restoration/east_meadow", json={"future": None})
    assert (await session.scalar(select(LandPlot.trail))) is None


POND_FARM = build_layout([], {"brook_clearing"}, pond=True)
BROOK = POND_FARM.land["brook_clearing"].rect
WATER = {(BROOK.x + x, BROOK.y + y) for x, y, _ in POND}


@pytest.fixture
async def brook_land(session, garden):
    session.add(LandPlot(garden_id=garden.id, plot_key="brook_clearing", bought_at=DEFAULT_NOW))
    await session.commit()


def test_the_pond_lies_in_the_clearing_and_cuts_nothing_off():
    assert all(POND_FARM.rows[y][x] == "d" for x, y in WATER)
    assert all(build_layout([], {"brook_clearing"}).rows[y][x] == "g" for x, y in WATER)
    grass = {
        (x, y)
        for y in range(BROOK.y, BROOK.y + BROOK.h)
        for x in range(BROOK.x, BROOK.x + BROOK.w)
        if POND_FARM.rows[y][x] == "g"
    }
    assert grass <= walked(POND_FARM, set(), set())
    assert not any(can_place(POND_FARM, x, y, set()) for x, y in WATER)


async def test_digging_a_pond_by_the_brook(client, session, garden, brook_land):
    response = await client.put("/api/restoration/brook_clearing", json={"future": "pond"})
    assert response.json() == {"plot_key": "brook_clearing", "future": "pond", "sown_on": None}
    farm = (await client.get("/api/farm")).json()
    brook = next(land for land in farm["land"] if land["key"] == "brook_clearing")
    assert {(x, y) for x, y, kind in brook["features"] if kind == "d"} == WATER
    x, y = min(WATER)
    assert farm["layout"]["rows"][y][x] == "d"
    shrub = await client.post("/api/farm/landscape", json={"kind": "box_shrub", "spots": [{"x": x, "y": y, "layer": "plant"}]})
    assert shrub.json()["detail"] == "That can't go there."
    await client.put("/api/restoration/brook_clearing", json={"future": None})
    assert (await client.get("/api/farm")).json()["layout"]["rows"][y][x] == "g"


async def test_a_pond_is_refused_anywhere_but_beside_the_brook(client, session, garden, meadow_land, brook_land):
    response = await client.put("/api/restoration/east_meadow", json={"future": "pond"})
    assert response.status_code == 409
    assert response.json()["detail"] == "Only Brook Clearing has a brook to feed a pond."
    row = await session.scalar(select(LandPlot.future).where(LandPlot.plot_key == "east_meadow"))
    assert row is None


async def test_a_pond_waits_for_its_ground_to_be_cleared(client, session, garden, brook_land):
    x, y = min(WATER)
    session.add(OwnedDecoration(garden_id=garden.id, item_key="barrel", x=x, y=y))
    await session.commit()
    response = await client.put("/api/restoration/brook_clearing", json={"future": "pond"})
    assert response.status_code == 409
    assert await session.scalar(select(LandPlot.future)) is None
