from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.animals.catalogue import ANIMALS
from app.animals.models import AdoptedAnimal
from app.models import Garden


async def owned_animals(session: AsyncSession, garden: Garden) -> dict[str, int]:
    """How many of each kind the farm has: the ones it started with and the ones he adopted."""
    rows = await session.execute(
        select(AdoptedAnimal.species, func.count()).where(AdoptedAnimal.garden_id == garden.id).group_by(AdoptedAnimal.species)
    )
    adopted = dict(rows.all())
    return {animal.key: animal.home + adopted.get(animal.key, 0) for animal in ANIMALS}
