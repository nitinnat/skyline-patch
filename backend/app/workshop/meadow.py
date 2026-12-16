from datetime import date, timedelta

from app.restoration.natives import Native

# As `frontend/src/farm/meadowPlot.ts` grows the meadow: seed sprouts three weeks after sowing, or the next March when
# those weeks end in the winter rest. Lady Bird Johnson Wildflower Center,
# https://www.wildflower.org/learn/how-to/plant-wildflower-meadow; UNH Extension,
# https://extension.unh.edu/resource/planting-pollinators-establishing-wildflower-meadow-seed-fact-sheet.
SPROUT_DAYS = 21
REST = (11, 12, 1, 2)
SPRING = 3


def sprouted_on(sown_on: date) -> date:
    ready = sown_on + timedelta(days=SPROUT_DAYS)
    if ready.month not in REST:
        return ready
    return date(ready.year + (1 if ready.month >= SPRING else 0), SPRING, 1)


def in_bloom(sown_on: date, today: date, natives: list[Native]) -> bool:
    """A sown meadow is in flower once it is up and one of its natives is in its bloom months."""
    return today >= sprouted_on(sown_on) and any(today.month in native.bloom for native in natives)
