import logging
import re
from urllib.parse import quote

import httpx
from pydantic import BaseModel, Field

from app.outside import fetch

logger = logging.getLogger(__name__)

INATURALIST_URL = "https://api.inaturalist.org/v1/taxa/autocomplete"
WIKIPEDIA_URL = "https://en.wikipedia.org/api/rest_v1/page/summary/"
PLANTS_TAXON = 47126
SPECIES_RANK_LEVEL = 10
MAX_CANDIDATES = 8
FETCH_SECONDS = 4
MAX_NOTES = 300
SENTENCE_END = re.compile(r"(?<=[a-z0-9)]{2}[.!?])\s+(?=[A-Z])")


class Candidate(BaseModel):
    common_name: str | None
    scientific_name: str
    rank: str
    inat_id: int


class Taxon(BaseModel):
    id: int
    name: str
    rank: str
    rank_level: float
    preferred_common_name: str | None = None


class Taxa(BaseModel):
    results: list[Taxon]


class Summary(BaseModel):
    type: str
    extract: str = Field(default="")


async def search_online(q: str, client: httpx.AsyncClient) -> list[Candidate]:
    """Raises as `fetch` does, and ValueError when iNaturalist's answer is not a list of taxa. Only species and
    lower ranks are kept."""
    answer = await fetch(
        client, INATURALIST_URL, FETCH_SECONDS,
        params={"q": q, "taxon_id": PLANTS_TAXON, "is_active": "true", "per_page": 20, "locale": "en"},
    )
    taxa = [taxon for taxon in Taxa.model_validate_json(answer).results if taxon.rank_level <= SPECIES_RANK_LEVEL]
    return [
        Candidate(common_name=taxon.preferred_common_name, scientific_name=taxon.name, rank=taxon.rank, inat_id=taxon.id)
        for taxon in taxa[:MAX_CANDIDATES]
    ]


async def fetch_summary(scientific_name: str, client: httpx.AsyncClient) -> str | None:
    """The first two sentences of the species' Wikipedia summary, cut to MAX_NOTES characters, or None when there is
    none or it cannot be had. The name is one path segment, so it cannot reach another page."""
    try:
        summary = Summary.model_validate_json(
            await fetch(client, WIKIPEDIA_URL + quote(scientific_name.replace(" ", "_"), safe=""), FETCH_SECONDS)
        )
    except (httpx.HTTPError, ValueError, TimeoutError) as exc:
        logger.warning("[fetch_summary] Wikipedia failed with %s", type(exc).__name__)
        return None
    if summary.type != "standard" or not summary.extract.strip():
        return None
    notes = " ".join(SENTENCE_END.split(summary.extract.strip())[:2])
    if len(notes) <= MAX_NOTES:
        return notes
    cut = notes.rfind(" ", 0, MAX_NOTES - 3)
    return notes[: cut if cut > 0 else MAX_NOTES - 3] + "..."
