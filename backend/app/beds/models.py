from datetime import date

from sqlalchemy import CheckConstraint, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# A vegetable bed is a decoration the gardener places on the farm, turned like any other, and the one pot that holds
# its plantings in an area of its own, whose width and depth are the bed's size in its unturned frame.
class RaisedBed(Base):
    __tablename__ = "raised_beds"

    decoration_id: Mapped[int] = mapped_column(ForeignKey("owned_decorations.id"), primary_key=True)
    pot_id: Mapped[int] = mapped_column(ForeignKey("pots.id"), unique=True)


# The squares one planting covers, counted from the bed's corner in its unturned frame, how many plants grow on them,
# and the day the seed went in or the seedlings were planted out.
class BedPlanting(Base):
    __tablename__ = "bed_plantings"
    __table_args__ = (
        CheckConstraint("sown_on IS NOT NULL OR planted_out_on IS NOT NULL", name="ck_bed_plantings_started"),
    )

    plant_id: Mapped[int] = mapped_column(ForeignKey("plants.id", ondelete="CASCADE"), primary_key=True)
    x: Mapped[int]
    y: Mapped[int]
    w: Mapped[int]
    h: Mapped[int]
    count: Mapped[int]
    sown_on: Mapped[date | None]
    planted_out_on: Mapped[date | None]
