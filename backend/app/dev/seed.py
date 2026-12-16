import argparse
import asyncio
import os
import shutil
import socket
from collections.abc import Callable
from datetime import datetime, timedelta
from pathlib import Path

from sqlalchemy import make_url, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.catalogue import match_name
from app.config import settings
from app.db import SessionLocal, engine
from app.deps import get_now
from app.dev.established import COINS, LEVEL, WEEKS, establish, xp_for
from app.models import Area, CareProfile, Category, Garden, Plant, Pot, PotSize, Stage, Sun
from app.profiles.data import species_key

# name: category, water interval in days, coldest and hottest temperature in F, strongest gust in mph
PROFILES = {
    "Basil": (Category.leafy_herb, 2, 50, 95, 30),
    "Tomato": (Category.fruiting, 2, 50, 95, 30),
    "Marigold": (Category.flowering, 3, 40, 95, 35),
    "Aloe": (Category.succulent, 14, 40, 105, 40),
    "Rosemary": (Category.shrub, 7, 20, 100, 45),
    "Fern": (Category.generic, 3, 40, 90, 25),
    "Mint": (Category.leafy_herb, 2, 20, 90, 35),
}
AREAS = [
    (
        "East balcony",
        10,
        3,
        Sun.SE,
        False,
        [
            (0, 0, PotSize.M, [("Basil", Stage.growing)]),
            (4, 1, PotSize.L, [("Tomato", Stage.blooming), ("Marigold", Stage.seedling)]),
            (9, 2, PotSize.S, [("Aloe", Stage.dormant)]),
        ],
    ),
    (
        "West balcony",
        9,
        9,
        Sun.SW,
        True,
        [
            (1, 1, PotSize.L, [("Rosemary", Stage.growing)]),
            (4, 4, PotSize.M, [("Fern", Stage.growing)]),
            (8, 8, PotSize.S, [("Mint", Stage.seedling)]),
        ],
    ),
]


# --reset empties the database, so it runs only on the development stack's. Names alone can be borrowed (the dev
# Compose file started under the game's project name mounts the real garden under the dev names), so it needs all of:
# ALLOWED set to 1, which only docker-compose.dev.yml does; the database named DEV_DATABASE on the server DEV_SERVER,
# a name that resolves only on the garden-dev network; and a database that holds no garden or carries DEV_MARK, the
# comment only this seed writes. All are checked before any row or photo is touched.
ALLOWED = "GARDEN_DEV_SEED_ALLOWED"
DEV_DATABASE = "garden"
DEV_SERVER = "garden-dev-postgres"
DEV_MARK = "skyline-patch development seed"
PROFILES_SEEDED = ("demo", "established")


class GardenExists(Exception):
    pass


class NotDevelopment(Exception):
    pass


def addresses(host: str) -> set[str]:
    try:
        return {info[4][0] for info in socket.getaddrinfo(host, None)}
    except socket.gaierror:
        return set()


def require_development(database_url: str, allowed: bool, resolve: Callable[[str], set[str]] = addresses) -> None:
    if not allowed:
        raise NotDevelopment(
            f"Refused: --reset works only where {ALLOWED}=1, which only docker-compose.dev.yml sets. Nothing was changed."
        )
    url = make_url(database_url)
    if url.database != DEV_DATABASE:
        raise NotDevelopment(
            f"Refused: --reset works only on the development database '{DEV_DATABASE}', not '{url.database}'. "
            "Nothing was changed."
        )
    server = resolve(DEV_SERVER)
    if not server or resolve(url.host or "") != server:
        raise NotDevelopment(
            f"Refused: --reset works only on the development stack's database server, {DEV_SERVER}, and "
            f"'{url.host}' is not it. Nothing was changed."
        )


async def require_seeded_here(session: AsyncSession) -> None:
    if await session.scalar(select(Garden.id).limit(1)) is None:
        return
    mark = await session.scalar(
        text("SELECT shobj_description(oid, 'pg_database') FROM pg_database WHERE datname = current_database()")
    )
    if mark != DEV_MARK:
        raise NotDevelopment(
            "Refused: this database holds a garden that the development seed did not make. Nothing was changed."
        )


async def mark(session: AsyncSession) -> None:
    name = session.bind.dialect.identifier_preparer.quote(await session.scalar(text("SELECT current_database()")))
    await session.execute(text(f"COMMENT ON DATABASE {name} IS '{DEV_MARK}'"))


async def wipe(session: AsyncSession) -> None:
    tables = await session.scalars(
        text("SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> 'alembic_version'")
    )
    quote = session.bind.dialect.identifier_preparer.quote
    await session.execute(text(f"TRUNCATE {', '.join(map(quote, tables))} RESTART IDENTITY CASCADE"))


def photos(media: Path) -> list[Path]:
    return [entry for entry in media.iterdir() if entry.is_file() or entry.is_symlink()] if media.is_dir() else []


def clear_photos(media: Path, old: list[Path]) -> None:
    for entry in old:
        entry.unlink(missing_ok=True)
    shutil.rmtree(media / "thumbs", ignore_errors=True)


def catalogue_key(name: str) -> str | None:
    entry = match_name(name)
    return entry.key if entry else None


async def seed(session: AsyncSession, now: datetime, profile: str = "demo") -> None:
    if await session.scalar(select(Garden.id).limit(1)) is not None:
        raise GardenExists("A garden already exists. Nothing was seeded.")
    profiles = {
        name: CareProfile(
            species_key=species_key(name),
            display_name=name,
            category=category,
            water_interval_days=interval,
            min_temp_f=coldest,
            max_temp_f=hottest,
            max_wind_mph=gust,
            details={},
            needs_review=False,
            catalogue_key=catalogue_key(name),
        )
        for name, (category, interval, coldest, hottest, gust) in PROFILES.items()
    }
    established = profile == "established"
    added = now - timedelta(weeks=WEEKS) if established else now
    garden = Garden(
        name="Demo garden",
        latitude=40.0,
        longitude=-100.0,
        timezone="America/Chicago",
        xp=xp_for(LEVEL) if established else 0,
        coins=10 * COINS if established else 0,
        areas=[
            Area(
                name=name,
                width_ft=width,
                depth_ft=depth,
                sun=sun,
                rain_reaches=rain_reaches,
                sort_order=sort_order,
                pots=[
                    Pot(
                        x=x,
                        y=y,
                        size=size,
                        created_at=added,
                        plants=[
                            Plant(name=plant, stage=stage, care_profile=profiles[plant], created_at=added)
                            for plant, stage in plants
                        ],
                    )
                    for x, y, size, plants in pots
                ],
            )
            for sort_order, (name, width, depth, sun, rain_reaches, pots) in enumerate(AREAS)
        ],
    )
    session.add(garden)
    await session.flush()
    if established:
        await establish(session, garden, now)
        await session.flush()
    await mark(session)


async def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="seed")
    parser.add_argument("--reset", action="store_true", help="empty the development garden and its photos first")
    parser.add_argument("--profile", choices=PROFILES_SEEDED, default="demo")
    args = parser.parse_args(argv)
    old = []
    try:
        if args.reset:
            require_development(settings.database_url, os.environ.get(ALLOWED) == "1")
        async with SessionLocal() as session:
            if args.reset:
                await require_seeded_here(session)
                old = photos(settings.media_dir)
                await wipe(session)
            await seed(session, get_now(), args.profile)
            await session.commit()
        if args.reset:
            clear_photos(settings.media_dir, old)
    except (NotDevelopment, GardenExists) as refusal:
        raise SystemExit(str(refusal)) from None
    finally:
        await engine.dispose()
    print(f"Seeded the {args.profile} garden.")


if __name__ == "__main__":
    asyncio.run(main())
