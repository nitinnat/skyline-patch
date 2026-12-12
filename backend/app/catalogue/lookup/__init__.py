import logging
from dataclasses import dataclass
from datetime import datetime

import httpx
from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool

from app.catalogue.lookup.estimate import Estimate, estimate
from app.catalogue.lookup.online import Candidate, fetch_summary, search_online
from app.outside import WIKIPEDIA, Lookups
from app.profiles.data import species_key

__all__ = ["NOTES", "Candidate", "Estimate", "OnlinePlant", "estimate", "look_up", "search_online"]

logger = logging.getLogger(__name__)
NOTES = Lookups[str | None](WIKIPEDIA)


@dataclass(frozen=True)
class OnlinePlant:
    scientific_name: str
    name: str
    estimate: Estimate
    notes: str | None


async def look_up(
    scientific_name: str, common_name: str | None, client: httpx.AsyncClient, now: datetime
) -> OnlinePlant:
    name = (common_name or scientific_name).strip()
    return OnlinePlant(
        scientific_name=scientific_name,
        name=name[:1].upper() + name[1:],
        estimate=await run_in_threadpool(estimate, scientific_name),
        notes=await notes(scientific_name, client, now),
    )


async def notes(scientific_name: str, client: httpx.AsyncClient, now: datetime) -> str | None:
    """The species' summary, or None when Wikipedia fails or its budget is spent: notes never stop a plant being
    added."""
    key = species_key(scientific_name)
    try:
        return await NOTES.answer(key, now, lambda: fetch_summary(scientific_name, client))
    except HTTPException:
        logger.info("[lookup] Wikipedia budget spent, species=%s added without notes", key)
    except (httpx.HTTPError, ValueError, TimeoutError) as exc:
        logger.warning("[lookup] Wikipedia failed with %s, species=%s added without notes", type(exc).__name__, key)
    return None
