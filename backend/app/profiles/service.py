from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import CareProfile
from app.profiles.generator import ProfileClient, generate_profile, species_key


async def get_or_create_profile(session: AsyncSession, name: str, client: ProfileClient) -> CareProfile:
    key = species_key(name)
    by_key = select(CareProfile).where(CareProfile.species_key == key)
    profile = await session.scalar(by_key)
    if profile is None:
        data, needs_review = await generate_profile(name, client)
        profile = CareProfile(species_key=key, needs_review=needs_review, **data.model_dump())
        try:
            async with session.begin_nested():
                session.add(profile)
        except IntegrityError:
            # Another request created this species while ours was generating; the savepoint keeps our transaction alive.
            profile = (await session.execute(by_key)).scalar_one()
    return profile
