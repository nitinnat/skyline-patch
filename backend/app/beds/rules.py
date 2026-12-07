from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date

from app.models import QuestKind
from app.quests.rules import PotFacts, QuestDraft, Weather, draft, last_wet_on, rest_reason, water_due

# Seed sown straight into a bed needs the soil kept evenly moist until it comes up, which takes one to two weeks for
# most vegetables; a crust of dry soil over it is the commonest reason a sowing fails.
KEEP_MOIST_DAYS = 14


@dataclass(frozen=True)
class BedFacts:
    """`sown` holds the days of the bed's plantings that went in as seed, for those not since planted out."""

    name: str
    sown: tuple[date, ...] = ()


def keeping_moist(bed: BedFacts, today: date) -> bool:
    return any(0 <= (today - day).days < KEEP_MOIST_DAYS for day in bed.sown)


def bed_water_due(pot: PotFacts, bed: BedFacts, weather: Weather, today: date) -> bool:
    """The bed's own interval once its sowings are up; before that, a little every day it has not been wet."""
    if not keeping_moist(bed, today):
        return water_due(pot, weather, today)
    if not pot.plants or rest_reason(pot, weather, today) is not None:
        return False
    wet = last_wet_on(pot, weather, today)
    return wet is None or wet < today


def water_reason(bed: BedFacts, today: date) -> str:
    if keeping_moist(bed, today):
        return f"Fresh sowings in the {bed.name}: keep the soil moist until they come up."
    return f"The {bed.name} is due for water. Check the soil first, then water the whole bed."


def with_beds(
    drafts: Sequence[QuestDraft], pots: Sequence[PotFacts], beds: Mapping[int, BedFacts], weather: Weather, today: date
) -> list[QuestDraft]:
    """A bed is one pot with many plantings, watered as one: its Water quest follows the bed's rule and names the bed.
    Look ins, shelter and harvests stay with each planting."""
    kept = [draft for draft in drafts if draft.kind is not QuestKind.water or draft.pot_id not in beds]
    for pot in pots:
        bed = beds.get(pot.id)
        if bed is not None and bed_water_due(pot, bed, weather, today):
            first = min(pot.plants, key=lambda plant: plant.id)
            kept.append(draft(QuestKind.water, pot.id, first.id, water_reason(bed, today)))
    return kept
