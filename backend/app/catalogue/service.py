import re
from collections import Counter
from functools import cache
from itertools import chain
from pathlib import Path
from typing import Annotated, Any

from pydantic import BeforeValidator, TypeAdapter, ValidationInfo

from app.catalogue.schemas import Entry, Form, Light, Look, ModelId, default_look
from app.models import Category
from app.profiles.data import species_key

PLANTS_DIR = Path(__file__).parent / "plants"
ENTRIES = TypeAdapter(list[Entry])


def unique(entries: list[Entry]) -> list[Entry]:
    names = [species_key(entry.name) for entry in entries]
    aliases = [[species_key(alias) for alias in entry.aliases] for entry in entries]
    problems = [f"duplicate key {key}" for key, n in Counter(entry.key for entry in entries).items() if n > 1]
    problems += [f"duplicate name {name}" for name, n in Counter(names).items() if n > 1]
    problems += [f"alias {alias} used twice" for alias, n in Counter(chain.from_iterable(aliases)).items() if n > 1]
    problems += [
        f"{entry.key} has alias {alias}, the name of another entry"
        for entry, name, own in zip(entries, names, aliases, strict=True)
        for alias in own
        if alias != name and alias in names
    ]
    if problems:
        raise ValueError("; ".join(problems))
    return entries


def load_entries(directory: Path) -> list[Entry]:
    entries = []
    for path in sorted(directory.glob("*.json")):
        try:
            entries += ENTRIES.validate_json(path.read_bytes())
        except ValueError as exc:
            raise ValueError(f"{path.name}: {exc}") from None
    return unique(entries)


def tier(query: str, text: str) -> int | None:
    if text == query:
        return 0
    if text.startswith(query):
        return 1
    if re.search(rf"\b{re.escape(query)}", text):
        return 2
    if query in text:
        return 3
    return None


class Catalogue:
    def __init__(self, entries: list[Entry]) -> None:
        self.entries = sorted(entries, key=lambda entry: entry.name.lower())
        self.texts = [
            [species_key(text) for text in (entry.name, entry.scientific_name, *entry.aliases)] for entry in self.entries
        ]
        # What sowing searches for first: plants grown from seed, then other edibles (every edible has growth data).
        self.sowable = [2 if not entry.growth else 0 if entry.growth.germinate_days else 1 for entry in self.entries]
        self.by_name = {species_key(text): entry for entry in entries for text in (entry.name, *entry.aliases)}
        self.by_key = {entry.key: entry for entry in entries}
        self.by_scientific_name: dict[str, Entry] = {}
        for entry in entries:
            self.by_scientific_name.setdefault(species_key(entry.scientific_name), entry)

    def get(self, key: str) -> Entry | None:
        return self.by_key.get(key)

    def search(self, q: str, limit: int = 20, seeds: bool = False) -> list[Entry]:
        query = species_key(q)
        if not query:
            return []
        ranked = []
        for position, (entry, texts) in enumerate(zip(self.entries, self.texts, strict=True)):
            # Each kind of match counts three times: the name ranks above an alias, and an alias above the scientific name.
            # Of equal matches the shorter name is the closer one.
            kinds = [0, 2, *(1 for _ in entry.aliases)]
            tiers = [3 * t + kind for kind, t in zip(kinds, (tier(query, text) for text in texts), strict=True) if t is not None]
            if tiers:
                ranked.append((self.sowable[position] if seeds else 0, min(tiers), len(entry.name), position, entry))
        return [entry for *_, entry in sorted(ranked)[:limit]]

    def match_name(self, name: str) -> Entry | None:
        return self.by_name.get(species_key(name))

    def match_scientific_name(self, scientific_name: str, common_name: str | None) -> Entry | None:
        """Several entries can share a scientific name: the one named by the common name wins, else the first in the
        files."""
        named = self.match_name(common_name) if common_name else None
        if named is not None and species_key(named.scientific_name) == species_key(scientific_name):
            return named
        return self.by_scientific_name.get(species_key(scientific_name))


@cache
def catalogue() -> Catalogue:
    return Catalogue(load_entries(PLANTS_DIR))


def search(q: str, limit: int = 20, seeds: bool = False) -> list[Entry]:
    return catalogue().search(q, limit, seeds)


def get(key: str) -> Entry | None:
    return catalogue().get(key)


def match_name(name: str) -> Entry | None:
    return catalogue().match_name(name)


def shown(field: str, stored: Any, catalogue_key: str | None, category: Category) -> Any:
    """How a profile looks is read from its catalogue entry each time it is shown, so the catalogue's latest word wins.
    The stored columns speak only for a profile with no entry (an online estimate), then the category default."""
    entry = get(catalogue_key) if catalogue_key else None
    if entry is not None:
        return getattr(entry, field)
    if stored is None and field in ("form", "look"):
        return dict(zip(("form", "look"), default_look(category), strict=True))[field]
    return stored


def match_scientific_name(scientific_name: str, common_name: str | None = None) -> Entry | None:
    return catalogue().match_scientific_name(scientific_name, common_name)


def shown_from_profile(field: str) -> BeforeValidator:
    """Reads catalogue_key and category from the fields already validated, so a model must declare both before
    any Shown field."""

    def pick(stored: Any, info: ValidationInfo) -> Any:
        return shown(field, stored, info.data["catalogue_key"], info.data["category"])

    return BeforeValidator(pick)


ShownModel = Annotated[ModelId | None, shown_from_profile("model")]
ShownForm = Annotated[Form, shown_from_profile("form")]
ShownLook = Annotated[Look, shown_from_profile("look")]
ShownLight = Annotated[Light | None, shown_from_profile("light")]
ShownNotes = Annotated[str | None, shown_from_profile("notes")]
