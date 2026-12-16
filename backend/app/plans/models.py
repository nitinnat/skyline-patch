from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# A crop planned for a block of a vegetable bed's squares in a coming season. A plan is his intention only: it holds no
# plant of the garden's and writes no care.
class PlanItem(Base):
    __tablename__ = "plan_items"
    __table_args__ = (Index("ix_plan_items_garden_season", "garden_id", "season"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    season: Mapped[str]
    decoration_id: Mapped[int] = mapped_column(ForeignKey("owned_decorations.id", ondelete="CASCADE"))
    catalogue_key: Mapped[str]
    x: Mapped[int]
    y: Mapped[int]
    w: Mapped[int]
    h: Mapped[int]
    count: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
