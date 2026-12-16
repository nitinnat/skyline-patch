import logging
from datetime import date

from app.journal.year_on_year import YearSummary, calendar_gap, compare
from app.models import LogAction, Stage
from tests.test_almanac import spell, with_frosts
from tests.test_journal import at, log
from tests.test_on_this_day import measured, noon


def summary(firsts=None, picked=(), first_frost=None) -> YearSummary:
    return YearSummary(firsts=firsts or {}, picked=tuple(picked), first_frost=first_frost)


def test_a_first_is_earlier_later_or_the_same_by_the_calendar():
    last = summary({("first_harvest", "Tomato"): date(2025, 7, 20), ("first_flower", "Basil"): date(2025, 5, 1),
                    ("first_flower", "Marigold"): date(2025, 6, 3)})
    this = summary({("first_harvest", "Tomato"): date(2026, 7, 11), ("first_flower", "Basil"): date(2026, 5, 4),
                    ("first_flower", "Marigold"): date(2026, 6, 3)})

    assert [(line.kind, line.name, line.change) for line in compare(this, last)] == [
        ("first_harvest", "Tomato", -9),
        ("first_flower", "Marigold", 0),
        ("first_flower", "Basil", 3),
    ]


def test_a_fact_only_one_year_holds_gives_no_line():
    last = summary({("first_harvest", "Tomato"): date(2025, 7, 20)}, picked=[date(2025, 7, 20)])
    this = summary({("first_harvest", "Pepper"): date(2026, 8, 1)}, first_frost=date(2026, 10, 30))

    assert compare(this, last) == []


def test_harvests_count_more_fewer_or_as_many():
    last = summary(picked=[date(2025, 6, 1)] * 3)

    assert [line.change for line in compare(summary(picked=[date(2026, 6, 1)] * 5), last)] == [2]
    assert [line.change for line in compare(summary(picked=[date(2026, 6, 1)]), last)] == [-2]
    assert [line.change for line in compare(summary(picked=[date(2026, 6, 1)] * 3), last)] == [0]


def test_a_year_under_way_counts_last_year_s_harvests_only_to_the_same_date():
    last = summary(picked=[date(2025, 6, 1), date(2025, 6, 10), date(2025, 6, 11), date(2025, 9, 1)])

    [line] = compare(summary(picked=[date(2026, 6, 2)]), last, to_date=date(2026, 6, 10))

    assert (line.kind, line.change) == ("harvests", -1)


def test_first_frosts_compare_and_a_leap_day_moves_to_28_february():
    [line] = compare(summary(first_frost=date(2026, 11, 4)), summary(first_frost=date(2025, 10, 28)))

    assert (line.kind, line.on, line.change) == ("first_frost", date(2026, 11, 4), 7)
    assert calendar_gap(date(2025, 3, 1), date(2024, 2, 29)) == 1
    assert calendar_gap(date(2028, 3, 1), date(2027, 2, 28)) == 2


async def test_the_year_on_year_lines_come_from_his_own_records(client, session, set_now, pot, plant, garden, caplog):
    caplog.set_level(logging.INFO, logger="app")
    await log(session, pot, LogAction.grew, at(date(2025, 5, 20)), plant, note=Stage.blooming)
    await log(session, pot, LogAction.picked, at(date(2025, 6, 20)), plant)
    await log(session, pot, LogAction.picked, at(date(2025, 6, 25)), plant)
    await log(session, pot, LogAction.picked, at(date(2025, 8, 1)), plant)
    await log(session, pot, LogAction.picked, at(date(2026, 6, 11)), plant)
    await log(session, pot, LogAction.picked, at(date(2026, 6, 12)), plant)
    await measured(session, garden, with_frosts(spell(date(2025, 7, 15), date(2025, 12, 1)), date(2025, 11, 4)))
    set_now(noon(date(2026, 6, 30)))

    out = (await client.get("/api/year-on-year/2026")).json()

    assert out == {
        "year": 2026,
        "to_date": "2026-06-30",
        "lines": [
            {"kind": "first_harvest", "change": -9, "name": "basil", "on": "2026-06-11"},
            {"kind": "harvests", "change": 0, "name": None, "on": None},
        ],
    }
    assert "[read_year_on_year] garden=1 year=2026 to_date=2026-06-30 lines=2" in caplog.text


async def test_a_past_year_compares_whole_years_and_its_frost(client, session, set_now, pot, plant, garden):
    await log(session, pot, LogAction.picked, at(date(2024, 7, 1)), plant)
    await log(session, pot, LogAction.picked, at(date(2025, 7, 1)), plant)
    await log(session, pot, LogAction.picked, at(date(2025, 12, 1)), plant)
    await measured(
        session, garden,
        with_frosts(spell(date(2024, 7, 15), date(2025, 12, 1)), date(2024, 10, 30), date(2025, 11, 4)),
    )
    set_now(noon(date(2026, 3, 1)))

    out = (await client.get("/api/year-on-year/2025")).json()

    assert out["to_date"] is None
    assert [(line["kind"], line["change"]) for line in out["lines"]] == [
        ("first_frost", 5), ("first_harvest", 0), ("harvests", 1)
    ]


async def test_a_year_out_of_range_is_refused(client, garden):
    assert (await client.get("/api/year-on-year/1")).status_code == 422
