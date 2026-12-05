from dataclasses import dataclass

import httpx
from starlette.concurrency import run_in_threadpool

from app.catalogue.lookup.estimate import Estimate, estimate
from app.catalogue.lookup.online import Candidate, fetch_summary, search_online

__all__ = ["Candidate", "Estimate", "OnlinePlant", "estimate", "look_up", "search_online"]


@dataclass(frozen=True)
class OnlinePlant:
    scientific_name: str
    name: str
    estimate: Estimate
    notes: str | None


async def look_up(scientific_name: str, common_name: str | None, client: httpx.AsyncClient) -> OnlinePlant:
    name = (common_name or scientific_name).strip()
    return OnlinePlant(
        scientific_name=scientific_name,
        name=name[:1].upper() + name[1:],
        estimate=await run_in_threadpool(estimate, scientific_name),
        notes=await fetch_summary(scientific_name, client),
    )
