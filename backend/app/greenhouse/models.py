from datetime import date

from sqlalchemy import ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# Seeds sown in a greenhouse tray: the plant they grow into, the run of cells from `first_cell` they fill, and when they
# were sown and came up. The row stays when the plant is potted up, so its start is never lost.
class Sowing(Base):
    __tablename__ = "sowings"

    plant_id: Mapped[int] = mapped_column(ForeignKey("plants.id", ondelete="CASCADE"), primary_key=True)
    first_cell: Mapped[int]
    cells: Mapped[int]
    sown_on: Mapped[date]
    sprouted_on: Mapped[date | None]
