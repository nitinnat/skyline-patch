import logging
from datetime import datetime
from enum import StrEnum
from zoneinfo import ZoneInfo

from sqlalchemy import DateTime, ForeignKey, UniqueConstraint, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from app.clock import garden_today
from app.db import Base
from app.farm.visitors import VISITORS
from app.models import Garden, WeatherDay, WeatherHour
from app.weather.service import measured_here

logger = logging.getLogger(__name__)

VisitorKey = StrEnum("VisitorKey", {key: key for key in VISITORS})


class Act(StrEnum):
    """The acts `frontend/src/world/sketches.ts` can sketch."""

    perched = "perched"
    ground = "ground"
    hover = "hover"
    settled = "settled"
    laying = "laying"
    preen = "preen"
    stretch = "stretch"
    dust = "dust"
    bathe = "bathe"
    sing = "sing"
    cache = "cache"
    bask = "bask"
    flick = "flick"
    dip = "dip"
    rest = "rest"
    sit_up = "sitUp"
    groom = "groom"
    dig = "dig"
    binky = "binky"
    croak = "croak"
    snap = "snap"


class Sketch(Base):
    """An act he watched a visitor do on the farm, kept with the hour's temperature and the day's rain."""

    __tablename__ = "sketches"
    __table_args__ = (UniqueConstraint("garden_id", "visitor_key", "act"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id", ondelete="CASCADE"))
    visitor_key: Mapped[str]
    act: Mapped[str]
    seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    temp_f: Mapped[float | None]
    precip_in: Mapped[float | None]


async def list_sketches(session: AsyncSession, garden: Garden) -> list[Sketch]:
    return list(await session.scalars(select(Sketch).where(Sketch.garden_id == garden.id).order_by(Sketch.seen_at)))


async def keep_sketch(
    session: AsyncSession, garden: Garden, visitor_key: VisitorKey, act: Act, now: datetime
) -> tuple[Sketch, bool]:
    """The first time an act is watched is the one kept, with the stored weather of that hour and day."""
    hour = now.astimezone(ZoneInfo(garden.timezone)).replace(minute=0, second=0, microsecond=0, tzinfo=None)
    temp_f = select(WeatherHour.temp_f).where(WeatherHour.garden_id == garden.id, WeatherHour.at == hour)
    precip_in = select(WeatherDay.precip_in).where(
        WeatherDay.garden_id == garden.id, WeatherDay.day == garden_today(garden.timezone, now), measured_here(garden)
    )
    new = await session.scalar(
        insert(Sketch)
        .values(
            garden_id=garden.id,
            visitor_key=visitor_key,
            act=act,
            seen_at=now,
            temp_f=temp_f.scalar_subquery(),
            precip_in=precip_in.scalar_subquery(),
        )
        .on_conflict_do_nothing(index_elements=[Sketch.garden_id, Sketch.visitor_key, Sketch.act])
        .returning(Sketch.id)
    )
    logger.info("[sketch] garden=%s visitor=%s act=%s new=%s", garden.id, visitor_key, act, new is not None)
    sketch = await session.scalar(
        select(Sketch).where(Sketch.garden_id == garden.id, Sketch.visitor_key == visitor_key, Sketch.act == act)
    )
    return sketch, new is not None
