from functools import cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, HttpUrl, TypeAdapter

from app.catalogue.service import get
from app.models import LogAction

Method = Literal["cutting", "division", "seed"]
ACTIONS: dict[Method, LogAction] = {
    "cutting": LogAction.cutting,
    "division": LogAction.divided,
    "seed": LogAction.seed_saved,
}
METHODS = {action: method for method, action in ACTIONS.items()}


class Propagation(BaseModel):
    """What extension sources say of each way to make more of a species. A method left out is one no source names
    for it, not one known to fail. `species` is a binomial or, where a source speaks of the whole genus, the genus."""

    species: str
    cutting: str | None
    division: str | None
    seed: str | None
    sources: list[HttpUrl]


@cache
def propagation() -> dict[str, Propagation]:
    facts = TypeAdapter(list[Propagation]).validate_json((Path(__file__).parent / "propagation.json").read_bytes())
    return {fact.species: fact for fact in facts}


def propagation_of(catalogue_key: str | None) -> Propagation | None:
    entry = get(catalogue_key) if catalogue_key else None
    if entry is None:
        return None
    words = entry.scientific_name.split()
    facts = propagation()
    return facts.get(" ".join(words[:2])) or facts.get(words[0])
