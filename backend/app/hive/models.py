from datetime import date

from sqlalchemy import ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# The farm's own beehive: the honey in it, in jars, made on the days before `since`, and the jars he has taken out.
class Hive(Base):
    __tablename__ = "hives"

    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"), primary_key=True)
    honey: Mapped[float] = mapped_column(default=0, server_default="0")
    since: Mapped[date]
    jars: Mapped[int] = mapped_column(default=0, server_default="0")
