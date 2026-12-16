from datetime import date

from sqlalchemy import ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# The sticks a gale night brought down under the farm's trees, gathered into the shed on `gathered_on`. A gale whose
# sticks are not gathered has no row: they lie under the trees until he gathers them.
class GaleWood(Base):
    __tablename__ = "gale_wood"

    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"), primary_key=True)
    fell_on: Mapped[date] = mapped_column(primary_key=True)
    gathered_on: Mapped[date]
