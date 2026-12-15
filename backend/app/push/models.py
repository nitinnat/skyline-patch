from datetime import date, datetime

from sqlalchemy import DateTime, ForeignKey, Index
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


# One browser that asked to be told. It goes when its device is removed; no device is the laptop's own browser,
# which needs no pairing. The endpoint is the push service's address for that browser and is a secret: whoever
# holds it can ask the service to deliver there.
class PushSubscription(Base):
    __tablename__ = "push_subscriptions"
    __table_args__ = (Index("ix_push_subscriptions_device", "device_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    device_id: Mapped[int | None] = mapped_column(ForeignKey("paired_devices.id", ondelete="CASCADE"))
    endpoint: Mapped[str] = mapped_column(unique=True)
    p256dh: Mapped[str]
    auth: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # When its push service last answered no to a note; cleared by the next note it takes.
    refused_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


# A night and a cause the garden has already been told about: the row is written before anything is sent, so each
# is told at most once.
class ShelterNotice(Base):
    __tablename__ = "shelter_notices"

    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"), primary_key=True)
    night: Mapped[date] = mapped_column(primary_key=True)
    cause: Mapped[str] = mapped_column(primary_key=True)
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
