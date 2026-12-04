import re
from urllib.parse import quote

import httpx
from pydantic import BaseModel, Field

INATURALIST_URL = "https://api.inaturalist.org/v1/taxa/autocomplete"
WIKIPEDIA_URL = "https://en.wikipedia.org/api/rest_v1/page/summary/"
PLANTS_TAXON = 47126
SPECIES_RANK_LEVEL = 10
MAX_CANDIDATES = 8
HEADERS = {"User-Agent": "garden-game/0.1"}
TIMEOUT = httpx.Timeout(4.0)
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
    """Raises httpx.HTTPError when iNaturalist cannot be reached and ValueError when its answer is not a list of
    taxa. Only species and lower ranks are kept."""
    response = await client.get(
        INATURALIST_URL,
        params={"q": q, "taxon_id": PLANTS_TAXON, "is_active": "true", "per_page": 20, "locale": "en"},
        headers=HEADERS,
        timeout=TIMEOUT,
    )
    response.raise_for_status()
    taxa = [taxon for taxon in Taxa.model_validate_json(response.content).results if taxon.rank_level <= SPECIES_RANK_LEVEL]
    return [
        Candidate(common_name=taxon.preferred_common_name, scientific_name=taxon.name, rank=taxon.rank, inat_id=taxon.id)
        for taxon in taxa[:MAX_CANDIDATES]
    ]


async def fetch_summary(scientific_name: str, client: httpx.AsyncClient) -> str | None:
    """The first two sentences of the species' Wikipedia summary, or None when there is none or it cannot be had."""
    try:
        response = await client.get(
            WIKIPEDIA_URL + quote(scientific_name.replace(" ", "_")),
            headers=HEADERS,
            timeout=TIMEOUT,
            follow_redirects=True,
        )
        response.raise_for_status()
        summary = Summary.model_validate_json(response.content)
    except (httpx.HTTPError, ValueError):
        return None
    if summary.type != "standard" or not summary.extract.strip():
        return None
    return " ".join(SENTENCE_END.split(summary.extract.strip())[:2])
