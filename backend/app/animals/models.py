from datetime import date
from uuid import UUID

from sqlalchemy import ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# An animal he adopted with coins, on top of the ones the farm starts with. `request_id` makes one adoption pay once
# however often the request arrives.
class AdoptedAnimal(Base):
    __tablename__ = "adopted_animals"
    __table_args__ = (UniqueConstraint("garden_id", "request_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"), index=True)
    species: Mapped[str]
    adopted_on: Mapped[date]
    request_id: Mapped[UUID]
