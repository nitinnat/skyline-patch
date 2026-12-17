from datetime import date, datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from sqlalchemy import DateTime, Enum, ForeignKey, Index, UniqueConstraint, false, text, true
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class Sun(StrEnum):
    N = "N"
    NE = "NE"
    E = "E"
    SE = "SE"
    S = "S"
    SW = "SW"
    W = "W"
    NW = "NW"


class PotSize(StrEnum):
    S = "S"
    M = "M"
    L = "L"


class Outfit(StrEnum):
    everyday = "everyday"
    weekend = "weekend"
    gardening = "gardening"


class AreaKind(StrEnum):
    balcony = "balcony"
    bed = "bed"
    indoor = "indoor"
    nursery = "nursery"
    ground = "ground"


class Room(StrEnum):
    living = "living"
    kitchen = "kitchen"


class Category(StrEnum):
    leafy_herb = "leafy_herb"
    fruiting = "fruiting"
    flowering = "flowering"
    succulent = "succulent"
    shrub = "shrub"
    generic = "generic"


class Stage(StrEnum):
    seedling = "seedling"
    growing = "growing"
    blooming = "blooming"
    dormant = "dormant"


class QuestKind(StrEnum):
    water = "water"
    protect = "protect"
    bring_out = "bring_out"
    look_in = "look_in"
    project = "project"


class Limit(StrEnum):
    cold = "cold"
    heat = "heat"
    wind = "wind"


class QuestStatus(StrEnum):
    open = "open"
    done = "done"
    expired = "expired"


class LogAction(StrEnum):
    watered = "watered"
    soil_wet = "soil_wet"
    sheltered = "sheltered"
    unsheltered = "unsheltered"
    looked_ok = "looked_ok"
    looked_off = "looked_off"
    stage_changed = "stage_changed"
    grew = "grew"
    photo = "photo"
    noticed = "noticed"
    looked_better = "looked_better"
    looked_same = "looked_same"
    looked_worse = "looked_worse"
    picked = "picked"
    sown = "sown"
    sprouted = "sprouted"
    potted_up = "potted_up"
    planted_out = "planted_out"
    noted = "noted"
    fed = "fed"
    cutting = "cutting"
    divided = "divided"
    seed_saved = "seed_saved"


def str_enum(enum: type[StrEnum]) -> Enum:
    return Enum(enum, native_enum=False, values_callable=lambda members: [member.value for member in members])


class Garden(Base):
    __tablename__ = "gardens"
    __table_args__ = (Index("uq_gardens_one", text("(true)"), unique=True),)

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    latitude: Mapped[float]
    longitude: Mapped[float]
    timezone: Mapped[str]
    place_name: Mapped[str | None]
    coins: Mapped[int] = mapped_column(default=0)
    xp: Mapped[int] = mapped_column(default=0, server_default="0")
    outfit: Mapped[Outfit] = mapped_column(str_enum(Outfit), default=Outfit.everyday, server_default=Outfit.everyday)
    beard: Mapped[bool] = mapped_column(default=True, server_default=true())
    wrap_up_on: Mapped[date | None]
    home_level: Mapped[int] = mapped_column(default=0, server_default="0")
    season_seen: Mapped[str | None]
    moved_on: Mapped[date | None]
    moved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    areas: Mapped[list["Area"]] = relationship(order_by="Area.sort_order, Area.id")


class Area(Base):
    __tablename__ = "areas"

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    name: Mapped[str]
    width_ft: Mapped[int]
    depth_ft: Mapped[int]
    sun: Mapped[Sun] = mapped_column(str_enum(Sun))
    rain_reaches: Mapped[bool]
    sort_order: Mapped[int]
    kind: Mapped[AreaKind] = mapped_column(str_enum(AreaKind), default=AreaKind.balcony, server_default=AreaKind.balcony)
    room: Mapped[Room | None] = mapped_column(str_enum(Room))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    pots: Mapped[list["Pot"]] = relationship(order_by="Pot.id", cascade="all, delete-orphan", passive_deletes=True)


class Pot(Base):
    __tablename__ = "pots"
    __table_args__ = (
        Index("uq_pots_area_cell", "area_id", "x", "y", unique=True, postgresql_where=text("removed_at IS NULL")),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    area_id: Mapped[int] = mapped_column(ForeignKey("areas.id", ondelete="CASCADE"))
    x: Mapped[int]
    y: Mapped[int]
    w: Mapped[int] = mapped_column(default=1, server_default=text("1"))
    h: Mapped[int] = mapped_column(default=1, server_default=text("1"))
    size: Mapped[PotSize] = mapped_column(str_enum(PotSize))
    sheltered: Mapped[bool] = mapped_column(default=False)
    interval_factor: Mapped[float] = mapped_column(default=1.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    plants: Mapped[list["Plant"]] = relationship(order_by="Plant.id", cascade="all, delete-orphan", passive_deletes=True)


class CareProfile(Base):
    __tablename__ = "care_profiles"
    __table_args__ = (UniqueConstraint("species_key", name="uq_care_profiles_species_key"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    species_key: Mapped[str]
    display_name: Mapped[str]
    category: Mapped[Category] = mapped_column(str_enum(Category))
    water_interval_days: Mapped[float]
    min_temp_f: Mapped[int]
    max_temp_f: Mapped[int]
    max_wind_mph: Mapped[int]
    details: Mapped[dict[str, Any]] = mapped_column(JSONB)
    needs_review: Mapped[bool]
    catalogue_key: Mapped[str | None]
    model: Mapped[str | None]
    form: Mapped[str | None]
    look: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    light: Mapped[str | None]
    notes: Mapped[str | None]


class Plant(Base):
    __tablename__ = "plants"
    __table_args__ = (Index("ix_plants_pot", "pot_id"), Index("ix_plants_parent_log", "parent_log_id"))

    id: Mapped[int] = mapped_column(primary_key=True)
    pot_id: Mapped[int] = mapped_column(ForeignKey("pots.id", ondelete="CASCADE"))
    care_profile_id: Mapped[int] = mapped_column(ForeignKey("care_profiles.id"))
    name: Mapped[str]
    variety: Mapped[str | None]
    stage: Mapped[Stage] = mapped_column(str_enum(Stage))
    last_looked_on: Mapped[date | None]
    created_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    journal_seen_on: Mapped[date | None]
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_reason: Mapped[str | None]
    # The logged cutting, division or saved seed the plant grew from, only where he named one.
    # A care log names its plant too, so this side of the loop is added after both tables.
    parent_log_id: Mapped[int | None] = mapped_column(
        ForeignKey("care_logs.id", ondelete="SET NULL", use_alter=True, name="plants_parent_log_id_fkey")
    )

    care_profile: Mapped[CareProfile] = relationship()


class Quest(Base):
    __tablename__ = "quests"
    __table_args__ = (
        Index(
            "uq_quests_kind_pot_day",
            "garden_id",
            "day",
            "kind",
            "pot_id",
            unique=True,
            postgresql_where=text("kind != 'look_in'"),
        ),
        Index("uq_quests_look_in_day", "garden_id", "day", unique=True, postgresql_where=text("kind = 'look_in'")),
        Index("ix_quests_pot", "pot_id"),
        Index("ix_quests_plant", "plant_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    day: Mapped[date]
    kind: Mapped[QuestKind] = mapped_column(str_enum(QuestKind))
    # A project's quest is the garden's, of no pot or plant.
    pot_id: Mapped[int | None] = mapped_column(ForeignKey("pots.id", ondelete="CASCADE"))
    plant_id: Mapped[int | None] = mapped_column(ForeignKey("plants.id", ondelete="CASCADE"))
    reason: Mapped[str]
    reward_coins: Mapped[int]
    status: Mapped[QuestStatus] = mapped_column(str_enum(QuestStatus), default=QuestStatus.open)
    answer: Mapped[str | None]
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    check_back: Mapped[bool] = mapped_column(default=False, server_default=false())
    # A Protect quest's limit and the weather past it, which is the first part of its reason.
    cause: Mapped[Limit | None] = mapped_column(str_enum(Limit))
    forecast: Mapped[str | None]
    # Stays set when an undo reopens the quest, so the quest pays once however often it is answered.
    paid: Mapped[bool] = mapped_column(default=False, server_default=false())


class CareLog(Base):
    __tablename__ = "care_logs"
    __table_args__ = (
        Index("ix_care_logs_pot_created", "pot_id", "created_at"),
        Index("ix_care_logs_plant_created", "plant_id", "created_at"),
        Index("ix_care_logs_garden_action", "garden_id", "action"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    pot_id: Mapped[int | None] = mapped_column(ForeignKey("pots.id", ondelete="SET NULL"))
    plant_id: Mapped[int | None] = mapped_column(ForeignKey("plants.id", ondelete="SET NULL"))
    quest_id: Mapped[int | None] = mapped_column(ForeignKey("quests.id", ondelete="SET NULL"))
    action: Mapped[LogAction] = mapped_column(str_enum(LogAction))
    note: Mapped[str | None]
    photo_path: Mapped[str | None]
    amount: Mapped[int | None]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class AnswerUndo(Base):
    """What a care answer replaced, kept so the answer can be taken back: each fact is the pot's or plant's value
    before the answer, and empty where the answer left it alone. `log_id` is the care log row the answer added. An
    undo deletes that row and this one stays, so it is no foreign key."""

    __tablename__ = "answer_undos"

    log_id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    answered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    interval_factor: Mapped[float | None]
    sheltered: Mapped[bool | None]
    last_looked_on: Mapped[date | None]
    undone_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class WeatherDay(Base):
    __tablename__ = "weather_days"

    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"), primary_key=True)
    day: Mapped[date] = mapped_column(primary_key=True)
    temp_min_f: Mapped[float]
    temp_max_f: Mapped[float]
    precip_in: Mapped[float]
    wind_gust_mph: Mapped[float]
    weather_code: Mapped[int | None]
    # Degrees the day's dominant wind blows from, as Open-Meteo gives it.
    wind_dir_deg: Mapped[float | None]
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class WeatherHour(Base):
    """The forecast hour by hour from the start of the garden's day; `at` is on the garden's wall clock."""
    __tablename__ = "weather_hours"

    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"), primary_key=True)
    at: Mapped[datetime] = mapped_column(primary_key=True)
    temp_f: Mapped[float]
    gust_mph: Mapped[float]


class OwnedDecoration(Base):
    __tablename__ = "owned_decorations"
    __table_args__ = (UniqueConstraint("garden_id", "request_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    item_key: Mapped[str]
    request_id: Mapped[UUID | None]
    x: Mapped[int | None]
    y: Mapped[int | None]
    turns: Mapped[int] = mapped_column(default=0, server_default="0")
    lit: Mapped[bool] = mapped_column(default=True, server_default=true())


class LandPlot(Base):
    __tablename__ = "land_plots"
    __table_args__ = (UniqueConstraint("garden_id", "plot_key"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    plot_key: Mapped[str]
    bought_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    future: Mapped[str | None]
    sown_on: Mapped[date | None]
    trail: Mapped[list[list[int]] | None] = mapped_column(JSONB)


class LandscapeTile(Base):
    __tablename__ = "landscape_tiles"
    __table_args__ = (UniqueConstraint("garden_id", "x", "y", "layer"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    x: Mapped[int]
    y: Mapped[int]
    layer: Mapped[str]
    kind: Mapped[str]


class Sighting(Base):
    __tablename__ = "sightings"

    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"), primary_key=True)
    kind: Mapped[str] = mapped_column(primary_key=True)
    # When the farm first met it; None for a kind seen only in his real garden so far.
    first_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    real_count: Mapped[int] = mapped_column(default=0, server_default="0")
    real_last_seen_on: Mapped[date | None]
    real_photo_path: Mapped[str | None]


class SeasonName(StrEnum):
    spring = "spring"
    summer = "summer"
    autumn = "autumn"
    winter = "winter"


class PostcardKind(StrEnum):
    season = "season"
    manual = "manual"
    moment = "moment"


class Postcard(Base):
    __tablename__ = "postcards"
    __table_args__ = (Index("ix_postcards_garden_created", "garden_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    season: Mapped[SeasonName] = mapped_column(str_enum(SeasonName))
    year: Mapped[int]
    kind: Mapped[PostcardKind] = mapped_column(str_enum(PostcardKind))
    photo_path: Mapped[str]
    caption: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class FirstKind(StrEnum):
    frost = "frost"
    snow = "snow"
    flower = "flower"
    harvest = "harvest"


# A first of the year the farm has marked with its moment: frost and snow keyed by the cold season's year, flower and
# harvest by the calendar year.
class YearFirst(Base):
    __tablename__ = "year_firsts"
    __table_args__ = (UniqueConstraint("garden_id", "kind", "year"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    garden_id: Mapped[int] = mapped_column(ForeignKey("gardens.id"))
    kind: Mapped[FirstKind] = mapped_column(str_enum(FirstKind))
    year: Mapped[int]
    marked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class PairedDevice(Base):
    __tablename__ = "paired_devices"

    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(unique=True)
    name: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    last_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class LaptopBrowser(Base):
    """A browser on the laptop that exchanged a link from bin/open-game. Kept apart from paired_devices, so a phone's
    token is never looked up as the laptop's, nor the laptop's as a phone's. It has two secrets, both stored as
    hashes: the cookie's token, which the browser sends to every port of the host, and a key the game's page keeps
    in storage only its own origin can read."""

    __tablename__ = "laptop_browsers"

    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(unique=True)
    key_hash: Mapped[str]
    name: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    last_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class LaptopLink(Base):
    """The one-time link bin/open-game made, until a browser exchanges it or it expires."""

    __tablename__ = "laptop_links"

    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
