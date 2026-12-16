from datetime import date

from sqlalchemy import ForeignKey, Index, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# A bunch of flowers gathered on the farm: from a pot's blooming plant, or as wildflowers from a sown meadow, whose
# plot is then the source and `plant_id` is empty. One a source a garden day; gathering is the farm's and changes
# nothing in the real garden.
class Bunch(Base):
    __tablename__ = "workshop_bunches"
    __table_args__ = (UniqueConstraint("garden_id", "source_kind", "source_id", "gathered_on"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    source_kind: Mapped[str]
    source_id: Mapped[int]
    plant_id: Mapped[int | None] = mapped_column(ForeignKey("plants.id", ondelete="SET NULL"))
    name: Mapped[str]
    gathered_on: Mapped[date]


# A bunch laid in the press on `started_on`, pressed flat and dry on `ready_on`. It waits there however long.
class Pressing(Base):
    __tablename__ = "pressings"
    __table_args__ = (Index("ix_pressings_garden", "garden_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    bunch_id: Mapped[int] = mapped_column(ForeignKey("workshop_bunches.id"), unique=True)
    started_on: Mapped[date]
    ready_on: Mapped[date]
    frame_id: Mapped[int | None] = mapped_column(ForeignKey("workshop_frames.id"))


# Up to three finished pressings mounted in a frame on `made_on`: the cottage wall piece `furniture_id`, kept in the
# shed until he hangs it.
class Frame(Base):
    __tablename__ = "workshop_frames"

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"), index=True)
    furniture_id: Mapped[int] = mapped_column(ForeignKey("owned_furniture.id"), unique=True)
    made_on: Mapped[date]


# A beeswax candle poured at the bench on `poured_on`, cured on `ready_on`, and once he sets it out, the farm piece
# `decoration_id` kept in the shed until he places it.
class Candle(Base):
    __tablename__ = "workshop_candles"

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"), index=True)
    poured_on: Mapped[date]
    ready_on: Mapped[date]
    decoration_id: Mapped[int | None] = mapped_column(ForeignKey("owned_decorations.id"), unique=True)
