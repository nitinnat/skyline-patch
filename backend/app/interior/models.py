from uuid import UUID

from sqlalchemy import ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# An indoor piece: stored while `interior` is null, otherwise at a tile inside that building, turned `turns` quarters
# clockwise from facing south (1 faces west), as decorations turn. A wall piece's tile is the floor in front of the wall it hangs on.
class OwnedFurniture(Base):
    __tablename__ = "owned_furniture"
    __table_args__ = (UniqueConstraint("garden_id", "request_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    item_key: Mapped[str]
    request_id: Mapped[UUID | None]
    interior: Mapped[str | None]
    x: Mapped[int | None]
    y: Mapped[int | None]
    turns: Mapped[int] = mapped_column(default=0, server_default="0")
