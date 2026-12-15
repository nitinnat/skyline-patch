import logging
from datetime import datetime
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query

from app.catalogue import Entry, search
from app.catalogue.lookup import Candidate, search_online
from app.catalogue.schemas import CatalogueHit
from app.deps import get_http, get_now
from app.outside import INATURALIST, Lookups, SearchText

logger = logging.getLogger(__name__)
router = APIRouter()
PLANTS = Lookups[list[Candidate]](INATURALIST)


@router.get("/catalogue", response_model=list[CatalogueHit])
async def search_catalogue(q: str = "", limit: Annotated[int, Query(ge=1, le=50)] = 20, seeds: bool = False) -> list[Entry]:
    return search(q, limit, seeds)


@router.get("/plant-search")
async def search_plants(
    q: SearchText = "", now: datetime = Depends(get_now), http: httpx.AsyncClient = Depends(get_http)
) -> list[Candidate]:
    if not q.strip():
        return []
    try:
        return await PLANTS.answer(q.strip().casefold(), now, lambda: search_online(q.strip(), http))
    except (httpx.HTTPError, ValueError, TimeoutError) as exc:
        logger.warning("[plant_search] iNaturalist failed with %s", type(exc).__name__)
        raise HTTPException(502, "The online plant search cannot be reached right now.") from None
