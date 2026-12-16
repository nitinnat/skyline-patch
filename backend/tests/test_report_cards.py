import logging
from datetime import UTC, date, datetime, timedelta

import pytest

from app.greenhouse.models import Sowing
from app.journal.report_cards import timing, watering
from app.models import Area, AreaKind, CareProfile, Category, LogAction, Plant, Pot, PotSize, Stage, Sun
from tests.conftest import DEFAULT_NOW
from tests.test_journal import at, frost, log

SOWN = date(2025, 8, 1)


@pytest.mark.parametrize(
    ("on", "sown_on", "against", "days"),
    [
        (date(2025, 9, 15), SOWN, "earlier", 45),
        (date(2025, 9, 20), SOWN, "within", 50),
        (date(2025, 9, 30), SOWN, "within", 60),
        (date(2025, 10, 10), SOWN, "later", 70),
        (date(2025, 6, 10), None, "in_season", None),
        (date(2025, 4, 10), None, "out_of_season", None),
        (None, SOWN, None, None),
    ],
)
def test_a_first_is_set_against_the_books_days_from_sowing_else_their_months(on, sown_on, against, days):
    found = timing(on, sown_on, (50, 60), [6, 7])

    assert (found.on, found.days, found.books, found.months, found.against) == (on, days, (50, 60), [6, 7], against)


def test_with_neither_a_sowing_day_nor_months_nothing_is_compared():
    assert timing(date(2025, 9, 20), None, (50, 60), None).against is None
    assert timing(date(2025, 9, 20), SOWN, None, None).against is None


def test_a_month_names_its_watering_pace_only_from_three_gaps_and_uses_the_usual_one():
    days = [date(2025, 7, d) for d in (1, 3, 5, 7, 20)] + [date(2025, 7, 20), date(2025, 8, 2), date(2025, 8, 4)]

    assert [(m.start, m.waterings, m.every_days) for m in watering(days)] == [
        (date(2025, 8, 1), 2, None),
        (date(2025, 7, 1), 6, 2.0),
    ]


def test_no_waterings_give_no_months():
    assert watering([]) == []


async def card_for(client, name: str) -> dict:
    r = await client.get("/api/almanac/plants")
    assert r.status_code == 200, r.text
    return next(card for card in r.json()["plants"] if card["plant"]["name"] == name)


async def tomato(session, pot, name="tomato", removed_at=None) -> Plant:
    profile = CareProfile(
        species_key=f"tomato-{name}", display_name="Tomato", category=Category.fruiting, water_interval_days=2,
        min_temp_f=50, max_temp_f=95, max_wind_mph=25, details={}, needs_review=False, catalogue_key="tomato",
    )
    plant = Plant(pot_id=pot.id, care_profile=profile, name=name, stage=Stage.blooming, removed_at=removed_at,
                  created_at=datetime(2025, 7, 1, tzinfo=UTC))
    session.add(plant)
    await session.commit()
    return plant


async def test_his_sown_tomato_is_measured_against_the_catalogue(client, session, garden, pot, caplog):
    caplog.set_level(logging.INFO, logger="app")
    plant = await tomato(session, pot)
    session.add(Sowing(plant_id=plant.id, first_cell=0, cells=1, sown_on=SOWN))
    await session.commit()
    for d in (1, 3, 5, 7):
        await log(session, pot, LogAction.watered, at(date(2025, 12, d)))
    await log(session, pot, LogAction.grew, at(SOWN + timedelta(days=50)), plant, "blooming")
    await log(session, pot, LogAction.picked, at(SOWN + timedelta(days=100)), plant, amount=3)
    await log(session, pot, LogAction.picked, at(SOWN + timedelta(days=104)), plant)
    await log(session, pot, LogAction.sheltered, at(date(2025, 12, 10)))
    await frost(session, garden, date(2025, 12, 11))
    await frost(session, garden, date(2025, 12, 12))

    card = await card_for(client, "tomato")

    assert (card["place"], card["removed"], card["sown_on"], card["day"]) == ("Balcony", None, "2025-08-01", 167)
    assert card["flowers"] == {"on": "2025-09-20", "days": 50, "books": [56, 56], "months": None, "against": "earlier"}
    assert card["harvest"] == {"on": "2025-11-09", "days": 100, "books": [82, 146], "months": None, "against": "within"}
    assert card["watering"] == [{"start": "2025-12-01", "waterings": 4, "every_days": 2.0}]
    assert (card["harvests"], card["picked"], card["frosts_sheltered"]) == (2, 3, 2)
    assert card["sources"][0].startswith("https://")
    assert "[read_report_cards] garden=1 growing=1 removed=0 sown=1" in caplog.text


async def test_a_bought_plant_has_no_days_from_sowing(client, session, garden, pot, plant):
    await log(session, pot, LogAction.picked, at(date(2026, 1, 2)), plant)

    card = await card_for(client, "basil")

    assert (card["sown_on"], card["day"]) == (None, None)
    assert card["harvest"] == {"on": "2026-01-02", "days": None, "books": None, "months": None, "against": None}
    assert card["flowers"]["on"] is None


async def test_a_removed_plant_keeps_its_card_only_if_it_gave_a_harvest_and_ends_the_day_it_went(
    client, session, garden, pot
):
    gone_at = datetime(2025, 11, 1, 18, tzinfo=UTC)
    picked = await tomato(session, pot, "picked tomato", removed_at=gone_at)
    await tomato(session, pot, "cleared tomato", removed_at=gone_at)
    await log(session, pot, LogAction.watered, at(date(2025, 10, 20)))
    await log(session, pot, LogAction.watered, at(date(2025, 11, 20)))
    await log(session, pot, LogAction.picked, gone_at, picked)

    body = (await client.get("/api/almanac/plants")).json()

    assert [card["plant"]["name"] for card in body["plants"]] == ["picked tomato"]
    card = body["plants"][0]
    assert card["removed"] == {"on": "2025-11-01", "how": "harvested"}
    assert card["day"] is None
    assert [month["start"] for month in card["watering"]] == ["2025-10-01"]


async def test_trays_are_left_out_and_growing_plants_come_before_removed_ones(client, session, garden, pot, plant):
    tray = Area(garden_id=garden.id, name="Tray", width_ft=2, depth_ft=1, sun=Sun.S, rain_reaches=False,
                sort_order=1, kind=AreaKind.nursery)
    session.add(tray)
    await session.flush()
    tray_pot = Pot(area_id=tray.id, x=0, y=0, size=PotSize.S, created_at=DEFAULT_NOW)
    session.add(tray_pot)
    await session.flush()
    await tomato(session, tray_pot, "seedlings")
    gone = await tomato(session, pot, "aubergine", removed_at=datetime(2025, 9, 1, tzinfo=UTC))
    await log(session, pot, LogAction.picked, datetime(2025, 8, 1, tzinfo=UTC), gone)

    body = (await client.get("/api/almanac/plants")).json()

    assert [(card["plant"]["name"], card["removed"] and card["removed"]["how"]) for card in body["plants"]] == [
        ("basil", None),
        ("aubergine", "cleared"),
    ]
    assert body["plants"][0]["watering"] == []
