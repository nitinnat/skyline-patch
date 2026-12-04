from typing import Annotated

from fastapi import APIRouter, Query

from app.catalogue import Entry, search
from app.catalogue.schemas import CatalogueHit

router = APIRouter()


@router.get("/catalogue", response_model=list[CatalogueHit])
async def search_catalogue(q: str = "", limit: Annotated[int, Query(ge=1, le=50)] = 20) -> list[Entry]:
    return search(q, limit)
