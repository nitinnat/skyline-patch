from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import CareProfile
from app.profiles.generator import ProfileClient, generate_profile, species_key


async def get_or_create_profile(session: AsyncSession, name: str, client: ProfileClient) -> CareProfile:
    key = species_key(name)
    profile = await session.scalar(select(CareProfile).where(CareProfile.species_key == key))
    if profile is None:
        data, needs_review = await generate_profile(name, client)
        profile = CareProfile(species_key=key, needs_review=needs_review, **data.model_dump())
        session.add(profile)
        await session.flush()
    return profile
