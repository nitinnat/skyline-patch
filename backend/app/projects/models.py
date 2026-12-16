from datetime import date

from sqlalchemy import ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# A seasonal project is claimed once for each year its season starts in, any other project once, with no year.
class ProjectClaim(Base):
    __tablename__ = "project_claims"
    __table_args__ = (UniqueConstraint("garden_id", "key", "year", postgresql_nulls_not_distinct=True),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    key: Mapped[str]
    year: Mapped[int | None]
    claimed_on: Mapped[date]
