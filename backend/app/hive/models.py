from datetime import date

from sqlalchemy import ForeignKey, Index
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# The farm's own beehive: the honey in it, in jars, made on the days before `since`, and the jars he has taken out.
# `blend` is how much of the honey in it came from each variety's blooms.
class Hive(Base):
    __tablename__ = "hives"

    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"), primary_key=True)
    honey: Mapped[float] = mapped_column(default=0, server_default="0")
    since: Mapped[date]
    jars: Mapped[int] = mapped_column(default=0, server_default="0")
    blend: Mapped[dict[str, float]] = mapped_column(JSONB, default=dict, server_default="{}")


# The jars one collection took out of the hive, named for the blooms most of that honey came from.
class HoneyJar(Base):
    __tablename__ = "honey_jars"
    __table_args__ = (Index("ix_honey_jars_garden", "garden_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    variety: Mapped[str]
    jars: Mapped[int]
    collected_on: Mapped[date]
