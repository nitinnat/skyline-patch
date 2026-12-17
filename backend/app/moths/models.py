from datetime import date, datetime

from sqlalchemy import ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# The evening and night hours of each fetch, on the garden's wall clock, kept after the forecast moves on so the moth
# sheet can read any night it was out.
class NightHour(Base):
    __tablename__ = "night_hours"

    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"), primary_key=True)
    at: Mapped[datetime] = mapped_column(primary_key=True)
    temp_f: Mapped[float]
    gust_mph: Mapped[float]


# The farm's moth sheet, out every night from `since`, the day it was first read on the farm after being placed.
class MothSheet(Base):
    __tablename__ = "moth_sheets"

    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"), primary_key=True)
    since: Mapped[date]
