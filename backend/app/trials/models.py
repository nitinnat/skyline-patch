from datetime import date

from sqlalchemy import CheckConstraint, ForeignKey, Index
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# A vegetable bed given over to the farm's trials: it holds no plant of the garden's, and its trial plantings are the
# farm's own, never in the garden's plants, care or harvests.
class TrialBed(Base):
    __tablename__ = "trial_beds"

    decoration_id: Mapped[int] = mapped_column(ForeignKey("owned_decorations.id"), primary_key=True)


# A catalogue plant tried over a block of the trial bed's squares, from the day it was sown or planted out.
class TrialPlanting(Base):
    __tablename__ = "trial_plantings"
    __table_args__ = (
        CheckConstraint("(sown_on IS NULL) <> (planted_out_on IS NULL)", name="ck_trial_plantings_started"),
        Index("ix_trial_plantings_bed", "decoration_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    decoration_id: Mapped[int] = mapped_column(ForeignKey("trial_beds.decoration_id"))
    catalogue_key: Mapped[str]
    x: Mapped[int]
    y: Mapped[int]
    w: Mapped[int]
    h: Mapped[int]
    count: Mapped[int]
    sown_on: Mapped[date | None]
    planted_out_on: Mapped[date | None]
