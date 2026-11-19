from datetime import date, datetime, timedelta, timezone

import pytest

from app.clock import garden_today


@pytest.mark.parametrize(
    ("tz", "now", "today"),
    [
        ("America/Chicago", "2026-01-16T05:30Z", date(2026, 1, 15)),
        ("America/Chicago", "2026-01-16T06:30Z", date(2026, 1, 16)),
        ("America/Chicago", "2026-07-16T04:30Z", date(2026, 7, 15)),
        ("America/Chicago", "2026-07-16T05:30Z", date(2026, 7, 16)),
        ("Pacific/Auckland", "2026-01-15T11:30Z", date(2026, 1, 16)),
        ("UTC", "2026-01-15T23:59Z", date(2026, 1, 15)),
    ],
)
def test_today_is_the_date_in_the_gardens_timezone(tz, now, today):
    assert garden_today(tz, datetime.fromisoformat(now)) == today


def test_now_may_carry_any_offset():
    now = datetime(2026, 1, 16, 10, 0, tzinfo=timezone(timedelta(hours=9)))

    assert garden_today("America/Chicago", now) == date(2026, 1, 15)
