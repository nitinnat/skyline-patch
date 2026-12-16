from datetime import date, datetime

from pydantic import BaseModel


class NightHourOut(BaseModel):
    at: datetime
    temp_f: float
    gust_mph: float


class MothSheetOut(BaseModel):
    since: date
    hours: list[NightHourOut]
