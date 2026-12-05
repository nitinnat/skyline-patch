from datetime import date, datetime
from zoneinfo import ZoneInfo


def garden_today(tz: str, now: datetime) -> date:
    return now.astimezone(ZoneInfo(tz)).date()
