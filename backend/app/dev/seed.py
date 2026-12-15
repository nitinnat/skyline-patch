import asyncio
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.catalogue import match_name
from app.db import SessionLocal, engine
from app.deps import get_now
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


class GardenExists(Exception):
    pass


def catalogue_key(name: str) -> str | None:
    entry = match_name(name)
    return entry.key if entry else None


async def seed(session: AsyncSession, now: datetime) -> None:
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
    session.add(
        Garden(
            name="Demo garden",
            latitude=40.0,
            longitude=-100.0,
            timezone="America/Chicago",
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
                            created_at=now,
                            plants=[
                                Plant(name=plant, stage=stage, care_profile=profiles[plant], created_at=now)
                                for plant, stage in plants
                            ],
                        )
                        for x, y, size, plants in pots
                    ],
                )
                for sort_order, (name, width, depth, sun, rain_reaches, pots) in enumerate(AREAS)
            ],
        )
    )
    await session.flush()


async def main() -> None:
    async with SessionLocal() as session:
        try:
            await seed(session, get_now())
        except GardenExists as refusal:
            raise SystemExit(str(refusal)) from None
        await session.commit()
    await engine.dispose()
    print("Seeded the demo garden: 2 areas, 6 pots, 7 plants.")


if __name__ == "__main__":
    asyncio.run(main())
