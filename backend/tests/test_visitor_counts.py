from datetime import date, timedelta

from app.farm.counts import VisitorCount, compare_seasons
from tests.conftest import DEFAULT_NOW


def counted(on: date, **tally: int) -> VisitorCount:
    return VisitorCount(counted_on=on, tally=tally)


def test_a_season_is_set_beside_the_same_season_a_year_before():
    counts = [
        counted(date(2026, 1, 10), american_robin=2, blue_jay=1),
        counted(date(2026, 1, 10), american_robin=1),
        counted(date(2025, 12, 20), northern_cardinal=3),
        counted(date(2025, 1, 5), american_robin=1),
        counted(date(2025, 6, 1), monarch=4),
    ]

    seasons = compare_seasons(counts, date(2026, 1, 15), 40.0)

    assert seasons["season"] == "winter"
    assert seasons["now"] == {
        "year": 2025,
        "counts": 3,
        "days": 2,
        "visitors": 7,
        "kinds": {"american_robin": 3, "blue_jay": 1, "northern_cardinal": 3},
    }
    assert seasons["before"] == {"year": 2024, "counts": 1, "days": 1, "visitors": 1, "kinds": {"american_robin": 1}}


def test_seasons_turn_over_in_the_south():
    seasons = compare_seasons([counted(date(2026, 1, 10), monarch=1)], date(2026, 1, 15), -35.0)

    assert seasons["season"] == "summer"
    assert seasons["now"]["visitors"] == 1


async def test_a_count_starts_empty_on_the_garden_day(client, garden):
    response = await client.post("/api/farm/counts")

    assert response.status_code == 200
    assert response.json() == {"id": response.json()["id"], "counted_on": "2026-01-15", "seconds": 0, "tally": {}}


async def test_a_count_keeps_its_tally_and_how_long_it_ran(client, garden, set_now):
    started = (await client.post("/api/farm/counts")).json()
    set_now(DEFAULT_NOW + timedelta(minutes=4))

    kept = await client.put(f"/api/farm/counts/{started['id']}", json={"tally": {"american_robin": 2, "monarch": 1}})

    assert kept.status_code == 200
    assert kept.json()["seconds"] == 240
    assert kept.json()["tally"] == {"american_robin": 2, "monarch": 1}
    seasons = (await client.get("/api/farm/counts")).json()
    assert seasons["season"] == "winter"
    assert seasons["now"]["visitors"] == 3
    assert seasons["before"] == {"year": 2024, "counts": 0, "days": 0, "visitors": 0, "kinds": {}}


async def test_a_count_is_capped_at_ten_minutes_and_closes_after(client, garden, set_now):
    started = (await client.post("/api/farm/counts")).json()
    set_now(DEFAULT_NOW + timedelta(minutes=10, seconds=30))
    late = await client.put(f"/api/farm/counts/{started['id']}", json={"tally": {"blue_jay": 1}})
    set_now(DEFAULT_NOW + timedelta(minutes=12))
    ended = await client.put(f"/api/farm/counts/{started['id']}", json={"tally": {"blue_jay": 2}})

    assert late.json()["seconds"] == 600
    assert ended.status_code == 409


async def test_a_tally_names_only_known_visitors_in_sane_numbers(client, garden):
    started = (await client.post("/api/farm/counts")).json()

    for tally in ({"dodo": 1}, {"blue_jay": 0}, {"blue_jay": 1000}, {"blue_jay": "many"}):
        assert (await client.put(f"/api/farm/counts/{started['id']}", json={"tally": tally})).status_code == 422
    assert (await client.put("/api/farm/counts/999", json={"tally": {}})).status_code == 404
    assert (await client.put("/api/farm/counts/0", json={"tally": {}})).status_code == 422
