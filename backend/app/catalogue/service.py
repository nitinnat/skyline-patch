import re
from collections import Counter
from collections.abc import Mapping
from functools import cache
from itertools import chain
from pathlib import Path
from typing import Any

from pydantic import TypeAdapter

from app.catalogue.schemas import Entry, Look, stored_look
from app.models import CareProfile
from app.profiles.generator import species_key

PLANTS_DIR = Path(__file__).parent / "plants"
LOOK_COLUMNS = ("catalogue_key", "model", "form", "look", "light", "notes")
ENTRIES = TypeAdapter(list[Entry])


def unique(entries: list[Entry]) -> list[Entry]:
    names = [species_key(entry.name) for entry in entries]
    aliases = [[species_key(alias) for alias in entry.aliases] for entry in entries]
    problems = [f"duplicate key {key}" for key, n in Counter(entry.key for entry in entries).items() if n > 1]
    problems += [f"duplicate name {name}" for name, n in Counter(names).items() if n > 1]
    problems += [f"alias {alias} used twice" for alias, n in Counter(chain.from_iterable(aliases)).items() if n > 1]
    problems += [
        f"{entry.key} has alias {alias}, the name of another entry"
        for entry, name, own in zip(entries, names, aliases)
        for alias in own
        if alias != name and alias in names
    ]
    if problems:
        raise ValueError("; ".join(problems))
    return entries


def validate_entries(raw: list[dict]) -> list[Entry]:
    return unique(ENTRIES.validate_python(raw))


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
        self.by_name = {species_key(text): entry for entry in entries for text in (entry.name, *entry.aliases)}
        self.by_key = {entry.key: entry for entry in entries}

    def get(self, key: str) -> Entry | None:
        return self.by_key.get(key)

    def search(self, q: str, limit: int = 20) -> list[Entry]:
        query = species_key(q)
        if not query:
            return []
        ranked = []
        for position, (entry, texts) in enumerate(zip(self.entries, self.texts)):
            tiers = [t for t in (tier(query, text) for text in texts) if t is not None]
            if tiers:
                ranked.append((min(tiers), position, entry))
        return [entry for *_, entry in sorted(ranked)[:limit]]

    def match_name(self, name: str) -> Entry | None:
        return self.by_name.get(species_key(name))


@cache
def catalogue() -> Catalogue:
    return Catalogue(load_entries(PLANTS_DIR))


def search(q: str, limit: int = 20) -> list[Entry]:
    return catalogue().search(q, limit)


def get(key: str) -> Entry | None:
    return catalogue().get(key)


def match_name(name: str) -> Entry | None:
    return catalogue().match_name(name)


def look_for(profile: CareProfile) -> Look:
    return stored_look(profile.look, profile.category)


def missing_columns(current: Mapping[str, Any], entry: Entry) -> dict[str, Any]:
    columns = {
        "catalogue_key": entry.key,
        "model": entry.model,
        "form": entry.form,
        "look": entry.look.model_dump(mode="json", exclude_none=True),
        "light": entry.light,
        "notes": entry.notes,
    }
    return {column: value for column, value in columns.items() if current[column] is None}
