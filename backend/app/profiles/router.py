from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.deps import get_session
from app.garden.schemas import ProfileOut, ProfilePatch
from app.models import CareProfile

router = APIRouter()


async def get_profile(profile_id: int, session: AsyncSession = Depends(get_session)) -> CareProfile:
    profile = await session.get(CareProfile, profile_id)
    if profile is None:
        raise HTTPException(404, "Care profile not found.")
    return profile


@router.get("/care-profiles/{profile_id}", response_model=ProfileOut)
async def read_profile(profile: CareProfile = Depends(get_profile)) -> CareProfile:
    return profile


@router.patch("/care-profiles/{profile_id}", response_model=ProfileOut)
async def update_profile(
    body: ProfilePatch, profile: CareProfile = Depends(get_profile), session: AsyncSession = Depends(get_session)
) -> CareProfile:
    for field, value in body.changes().items():
        setattr(profile, field, value)
    profile.needs_review = False
    await session.commit()
    return profile
