from datetime import date

from sqlalchemy import ForeignKey, Index
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# What was taken from the larder, by the plant key its produce is counted under: a batch made in the kitchen takes
# `amount` of it on `used_on`, for the `reason` it was taken.
class LarderUse(Base):
    __tablename__ = "larder_uses"
    __table_args__ = (Index("ix_larder_uses_garden", "garden_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    plant_key: Mapped[str]
    amount: Mapped[int]
    used_on: Mapped[date]
    reason: Mapped[str]


# A batch made in the kitchen by `method`, from the produce counted under `plant_key`, standing in the pantry for good.
class PantryItem(Base):
    __tablename__ = "pantry_items"
    __table_args__ = (Index("ix_pantry_items_garden", "garden_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    larder_use_id: Mapped[int] = mapped_column(ForeignKey("larder_uses.id"))
    method: Mapped[str]
    plant_key: Mapped[str]
    made_on: Mapped[date]
