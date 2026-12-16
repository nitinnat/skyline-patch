import logging
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.beds.models import BedPlanting, RaisedBed
from app.catalogue import get
from app.catalogue.lookup.estimate import family
from app.models import CareProfile, Garden, OwnedDecoration, Plant
from app.season import season_key

logger = logging.getLogger(__name__)

# Iowa State University Extension, "Crop Rotation in the Vegetable Garden": vegetables of one plant family should not
# grow in the same place for 3 to 4 years. The shorter interval is the one kept.
SOURCE = "https://yardandgarden.extension.iastate.edu/how-to/crop-rotation-vegetable-garden"
YEARS = 3


async def grown_since(session: AsyncSession, garden: Garden, since: date) -> list[dict]:
    """Every catalogued crop sown or planted out in his beds since `since`, gone or still growing, with its family by
    the bundled checklist. A crop whose family is unknown is left out."""
    started = func.coalesce(BedPlanting.sown_on, BedPlanting.planted_out_on)
    rows = await session.execute(
        select(BedPlanting, RaisedBed.decoration_id, CareProfile.catalogue_key, started)
        .join(Plant, Plant.id == BedPlanting.plant_id)
        .join(CareProfile, CareProfile.id == Plant.care_profile_id)
        .join(RaisedBed, RaisedBed.pot_id == Plant.pot_id)
        .join(OwnedDecoration, OwnedDecoration.id == RaisedBed.decoration_id)
        .where(OwnedDecoration.garden_id == garden.id, CareProfile.catalogue_key.is_not(None), started >= since)
        .order_by(started.desc(), BedPlanting.plant_id)
    )
    grown = []
    for planting, decoration_id, key, on in rows:
        entry = get(key)
        kin = family(entry.scientific_name) if entry else None
        if entry is None or kin is None:
            continue
        grown.append({
            "decoration_id": decoration_id, "x": planting.x, "y": planting.y, "w": planting.w, "h": planting.h,
            "catalogue_key": key, "name": entry.name, "family": kin, "started": on,
            "season": season_key(on, garden.latitude),
        })
    logger.info("[grown_since] garden=%s since=%s plantings=%s", garden.id, since, len(grown))
    return grown
