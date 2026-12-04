from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.catalogue import Entry, match_name
from app.catalogue.service import LOOK_COLUMNS, missing_columns
from app.models import CareProfile
from app.profiles.generator import default_profile, species_key

NUMBERS = {"category", "water_interval_days", "min_temp_f", "max_temp_f", "max_wind_mph"}


async def insert_profile(session: AsyncSession, profile: CareProfile) -> CareProfile:
    try:
        async with session.begin_nested():
            session.add(profile)
    except IntegrityError:
        # Another request created this species since we looked; the savepoint keeps our transaction alive.
        return (await session.execute(select(CareProfile).where(CareProfile.species_key == profile.species_key))).scalar_one()
    return profile


async def get_or_create_profile(session: AsyncSession, source: Entry | str) -> CareProfile:
    """A name that the catalogue knows is that catalogue entry. A profile already made for an entry, under its key
    or any of its names, keeps its numbers and gains the look columns it lacks. Any other name gets the standard
    numbers, marked for review."""
    entry = match_name(source) if isinstance(source, str) else source
    if entry is None:
        key = species_key(source)
        profile = await session.scalar(select(CareProfile).where(CareProfile.species_key == key))
        if profile is None:
            profile = await insert_profile(
                session, CareProfile(species_key=key, needs_review=True, **default_profile(source).model_dump())
            )
        return profile
    names = [species_key(name) for name in (entry.name, *entry.aliases)]
    profile = await session.scalar(
        select(CareProfile)
        .where(or_(CareProfile.catalogue_key == entry.key, CareProfile.species_key.in_(names)))
        .order_by(CareProfile.id)
        .limit(1)
    )
    if profile is None:
        profile = await insert_profile(
            session,
            CareProfile(
                species_key=names[0], display_name=entry.name, details={}, needs_review=False,
                **entry.model_dump(include=NUMBERS),
            ),
        )
    current = {column: getattr(profile, column) for column in LOOK_COLUMNS}
    for column, value in missing_columns(current, entry).items():
        setattr(profile, column, value)
    return profile
