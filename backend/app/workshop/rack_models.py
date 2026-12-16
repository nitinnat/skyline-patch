from datetime import date

from sqlalchemy import ForeignKey, Index, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# A wreath or a hanging bunch made from dried bunches. A wreath is for the cottage door, one a season; `season` is the
# season's key, as `app.season.season_key` gives it.
class DriedPiece(Base):
    __tablename__ = "dried_pieces"
    __table_args__ = (
        Index("ix_dried_pieces_garden", "garden_id"),
        Index("uq_dried_pieces_wreath_season", "garden_id", "season", unique=True,
              postgresql_where=text("kind = 'wreath'")),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    kind: Mapped[str]
    season: Mapped[str]
    made_on: Mapped[date]


# A bunch hung on the shed's rack on `hung_on`, dry on `ready_on`, until it goes into a piece. It hangs there however long.
class Drying(Base):
    __tablename__ = "dryings"
    __table_args__ = (Index("ix_dryings_garden", "garden_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    bunch_id: Mapped[int] = mapped_column(ForeignKey("workshop_bunches.id"), unique=True)
    hung_on: Mapped[date]
    ready_on: Mapped[date]
    piece_id: Mapped[int | None] = mapped_column(ForeignKey("dried_pieces.id"))
