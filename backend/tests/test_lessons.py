import logging
from datetime import date, timedelta

from app.greenhouse.models import Sowing
from app.journal.almanac import season_records
from app.journal.lessons import PotRecord, lessons, threads, times
from app.models import Area, LogAction, Pot, PotSize, Sun
from tests.conftest import DEFAULT_NOW
from tests.test_almanac import NORTH, SOUTH, spell
from tests.test_journal import at, log
from tests.test_report_cards import tomato

AUTUMN = date(2025, 9, 1)


def every(days: int, count: int, start: date = AUTUMN) -> list[date]:
    return [start + timedelta(days=days * n) for n in range(count)]


def kinds(out) -> list[str]:
    return [lesson.kind for lesson in out.lessons]


def test_ratios_read_as_words_where_they_are_whole():
    assert [times(r) for r in (2.1, 1.5, 3.0, 2.6)] == ["twice", "1.5 times", "three times", "2.5 times"]


def test_the_quickest_and_slowest_places_are_set_side_by_side_from_their_gaps():
    pots = [
        PotRecord("south balcony", "Basil", 4, every(2, 8)),
        PotRecord("north ledge", None, None, every(4, 8)),
    ]

    out = lessons(AUTUMN, NORTH, pots, [], [], [])

    places = out.lessons[0]
    assert (out.season, out.start, places.kind) == ("autumn", AUTUMN, "places")
    assert places.finding == "Pots in the south balcony needed water twice as often as those in the north ledge in autumn."
    assert places.numbers == [
        "south balcony: usually every 2 days, from 7 gaps between waterings",
        "north ledge: usually every 4 days, from 7 gaps between waterings",
    ]
    pace = out.lessons[1]
    assert pace.finding == "Your Basil needed water twice more often than the catalogue suggests in autumn."


def test_under_six_gaps_or_close_paces_teach_nothing():
    thin = [PotRecord("a", "Basil", 6, every(2, 6)), PotRecord("b", None, None, every(4, 6))]
    close = [PotRecord("a", "Basil", 3, every(3, 8)), PotRecord("b", None, None, every(4, 8))]

    assert lessons(AUTUMN, NORTH, thin, [], [], []).lessons == []
    assert lessons(AUTUMN, NORTH, close, [], [], []).lessons == []


def test_problems_are_paired_with_their_answers_and_need_three_answered():
    logged = [
        (1, AUTUMN, LogAction.noticed, "yellow_leaves"),
        (1, AUTUMN + timedelta(days=5), LogAction.looked_better, None),
        (2, AUTUMN, LogAction.noticed, "pests"),
        (2, AUTUMN + timedelta(days=5), LogAction.looked_worse, None),
        (3, AUTUMN, LogAction.noticed, "yellow_leaves"),
        (3, AUTUMN + timedelta(days=4), LogAction.looked_better, None),
        (3, AUTUMN + timedelta(days=6), LogAction.looked_same, None),
    ]
    found = threads(logged)

    assert [outcome for _, _, outcome in found] == ["better", "worse", "better"]
    out = lessons(AUTUMN, NORTH, [], [], found, [])
    assert out.lessons[0].finding == "Of the 3 problems you looked closer at in autumn, 2 looked better by the check-back."
    assert out.lessons[0].numbers == ["2 looked better", "0 looked same", "1 looked worse", "Most often seen: yellow leaves"]
    assert lessons(AUTUMN, NORTH, [], [], found[:2], []).lessons == []


def test_a_season_is_set_against_the_year_before_only_when_both_were_measured():
    days = spell(date(2024, 9, 1), date(2024, 12, 1), rain=0.1) | spell(AUTUMN, date(2025, 12, 1), rain=0.02)
    records = season_records(days, [], NORTH)

    out = lessons(AUTUMN, NORTH, [], [], [], records)

    assert out.lessons[0].finding == "Autumn 2025 brought 1.8 in of rain, 7.3 in less than autumn 2024."
    thin = season_records(spell(date(2024, 9, 1), date(2024, 10, 1)) | spell(AUTUMN, date(2025, 12, 1)), [], NORTH)
    assert lessons(AUTUMN, NORTH, [], [], [], thin).lessons == []


def test_the_southern_season_is_named_for_its_hemisphere():
    pots = [PotRecord("a", None, None, every(2, 8)), PotRecord("b", None, None, every(5, 8))]

    out = lessons(AUTUMN, SOUTH, pots, [], [], [])

    assert out.season == "spring"
    assert out.lessons[0].finding.endswith("in spring.")


async def test_his_last_season_reads_back_from_his_own_logs(client, session, garden, area, pot, caplog):
    caplog.set_level(logging.INFO, logger="app")
    ledge = Area(garden_id=garden.id, name="Ledge", width_ft=4, depth_ft=2, sun=Sun.N, rain_reaches=True, sort_order=1)
    session.add(ledge)
    await session.flush()
    shady = Pot(area_id=ledge.id, x=0, y=0, size=PotSize.M, created_at=DEFAULT_NOW)
    session.add(shady)
    await session.commit()
    plant = await tomato(session, pot)
    session.add(Sowing(plant_id=plant.id, first_cell=0, cells=1, sown_on=date(2025, 7, 1)))
    await session.commit()
    for day in every(2, 8):
        await log(session, pot, LogAction.watered, at(day))
    for day in every(5, 8):
        await log(session, shady, LogAction.watered, at(day))
    await log(session, pot, LogAction.grew, at(date(2025, 9, 1)), plant, "blooming")

    r = await client.get("/api/almanac/lessons")

    assert r.status_code == 200, r.text
    out = r.json()
    assert (out["season"], out["start"]) == ("autumn", "2025-09-01")
    assert [lesson["kind"] for lesson in out["lessons"]] == ["places", "timing"]
    assert out["lessons"][0]["finding"].startswith("Pots in the Balcony needed water 2.5 times as often")
    assert out["lessons"][1]["finding"] == (
        "Your tomato flowered 62 days from sowing in autumn, later than the 56 days the books give."
    )
    assert out["lessons"][1]["source"]
    assert "[read_lessons]" in caplog.text


async def test_with_nothing_logged_there_are_no_lessons(client, garden):
    r = await client.get("/api/almanac/lessons")

    assert r.status_code == 200, r.text
    assert r.json() == {"season": "autumn", "start": "2025-09-01", "lessons": []}
