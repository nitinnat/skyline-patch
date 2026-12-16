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


class Viability(BaseModel):
    """How many years saved seed typically keeps sprouting well, as the sources give it, stored cool and dry. A
    species left out is one no source gives years for."""

    species: str
    low: int
    high: int
    sources: list[HttpUrl]


def load[Fact: Propagation | Viability](kind: type[Fact], file: str) -> dict[str, Fact]:
    facts = TypeAdapter(list[kind]).validate_json((Path(__file__).parent / file).read_bytes())
    return {fact.species: fact for fact in facts}


@cache
def propagation() -> dict[str, Propagation]:
    return load(Propagation, "propagation.json")


@cache
def viability() -> dict[str, Viability]:
    return load(Viability, "viability.json")


def species_fact[Fact](facts: dict[str, Fact], catalogue_key: str | None) -> Fact | None:
    entry = get(catalogue_key) if catalogue_key else None
    if entry is None:
        return None
    words = entry.scientific_name.split()
    return facts.get(" ".join(words[:2])) or facts.get(words[0])


def propagation_of(catalogue_key: str | None) -> Propagation | None:
    return species_fact(propagation(), catalogue_key)


def viability_of(catalogue_key: str | None) -> Viability | None:
    return species_fact(viability(), catalogue_key)
