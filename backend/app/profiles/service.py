from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.catalogue.schemas import Entry
from app.catalogue.service import LOOK_COLUMNS, catalogue, missing_columns
from app.models import CareProfile
from app.profiles.generator import default_profile, species_key


async def insert_profile(session: AsyncSession, profile: CareProfile) -> CareProfile:
    try:
        async with session.begin_nested():
            session.add(profile)
    except IntegrityError:
        # Another request created this species since we looked; the savepoint keeps our transaction alive.
        return (await session.execute(select(CareProfile).where(CareProfile.species_key == profile.species_key))).scalar_one()
    return profile


def fill_look(profile: CareProfile, entry: Entry) -> CareProfile:
    for column, value in missing_columns({column: getattr(profile, column) for column in LOOK_COLUMNS}, entry).items():
        setattr(profile, column, value)
    return profile


async def profile_for_entry(session: AsyncSession, entry: Entry) -> CareProfile:
    """A profile already made for this plant, under its key or any of its names, keeps its numbers."""
    names = [species_key(name) for name in (entry.name, *entry.aliases)]
    profile = await session.scalar(
        select(CareProfile)
        .where(or_(CareProfile.catalogue_key == entry.key, CareProfile.species_key.in_(names)))
        .order_by(CareProfile.id)
        .limit(1)
    )
    if profile is None:
        numbers = entry.model_dump(include={"category", "water_interval_days", "min_temp_f", "max_temp_f", "max_wind_mph"})
        profile = await insert_profile(
            session,
            CareProfile(
                species_key=names[0], display_name=entry.name, details={}, needs_review=False, **numbers
            ),
        )
    return fill_look(profile, entry)


async def get_or_create_profile(session: AsyncSession, name: str) -> CareProfile:
    entry = catalogue().find(name)
    if entry is not None:
        return await profile_for_entry(session, entry)
    key = species_key(name)
    profile = await session.scalar(select(CareProfile).where(CareProfile.species_key == key))
    if profile is None:
        profile = await insert_profile(
            session, CareProfile(species_key=key, needs_review=True, **default_profile(name).model_dump())
        )
    return profile
