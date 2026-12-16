from datetime import date

from sqlalchemy import ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# The farm's henhouse: the eggs in its nest boxes, laid on the days before `since`, and the eggs he has collected into
# the larder, with the days he first and last collected.
class Coop(Base):
    __tablename__ = "coops"

    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"), primary_key=True)
    eggs: Mapped[float] = mapped_column(default=0, server_default="0")
    since: Mapped[date]
    collected: Mapped[int] = mapped_column(default=0, server_default="0")
    first_collected: Mapped[date | None]
    last_collected: Mapped[date | None]
