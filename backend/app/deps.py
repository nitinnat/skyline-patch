from collections.abc import AsyncIterator
from datetime import UTC, datetime

import httpx
from fastapi import Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import SessionLocal
from app.models import Garden


async def get_session() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session


def get_now() -> datetime:
    return datetime.now(UTC)


async def get_http() -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient() as client:
        yield client


async def current_garden(session: AsyncSession = Depends(get_session)) -> Garden:
    garden = await session.scalar(select(Garden))
    if garden is None:
        raise HTTPException(404, "No garden yet.")
    return garden
