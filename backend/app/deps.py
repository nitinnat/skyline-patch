from collections.abc import AsyncIterator
from datetime import UTC, datetime

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import SessionLocal
from app.profiles.generator import ClaudeProfileClient, ProfileClient


async def get_session() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session


def get_now() -> datetime:
    return datetime.now(UTC)


async def get_http() -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient() as client:
        yield client


def get_profile_client() -> ProfileClient:
    return ClaudeProfileClient(settings.anthropic_api_key, settings.care_profile_model)
