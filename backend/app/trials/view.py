from dataclasses import asdict
from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.beds.rules import Start
from app.beds.store import Bed
from app.catalogue import Entry, get
from app.garden.climate import Typical, typical_means
from app.models import Garden
from app.trials.growth import TrialGrowth, trial_growth
from app.trials.models import TrialBed, TrialPlanting
from app.trials.stress import Stress, stresses
from app.trials.verdict import judge, ready
from app.weather.client import DayWeather
from app.weather.service import measured_here, stored_days


async def trial_weather(
    session: AsyncSession, garden: Garden, today: date
) -> tuple[dict[date, DayWeather], Typical | None]:
    recorded = await stored_days(session, garden, date.min, today, measured_here(garden))
    return recorded, typical_means(recorded, garden.latitude) if recorded or garden.moved_on else None


def trial_facts(
    garden: Garden,
    planting: TrialPlanting,
    entry: Entry,
    today: date,
    recorded: dict[date, DayWeather],
    typical: Typical | None,
) -> tuple[TrialGrowth, list[Stress]]:
    start = Start(planting.sown_on, planting.planted_out_on)
    grown = trial_growth(entry, start, today, recorded, typical, garden.latitude < 0)
    return grown, stresses(entry, planting.sown_on or planting.planted_out_on, today, recorded)


async def trials_view(session: AsyncSession, garden: Garden, beds: list[Bed], today: date) -> dict[int, dict[str, Any]]:
    """Each trial bed's trials, by its decoration, grown on the garden's own stored weather since each went in."""
    ids = [bed.decoration.id for bed in beds]
    marked = set(await session.scalars(select(TrialBed.decoration_id).where(TrialBed.decoration_id.in_(ids))))
    plantings = (
        await session.scalars(
            select(TrialPlanting).where(TrialPlanting.decoration_id.in_(marked)).order_by(TrialPlanting.id)
        )
    ).all()
    recorded, typical = await trial_weather(session, garden, today) if plantings else ({}, None)

    def out(planting: TrialPlanting, entry: Entry) -> dict[str, Any]:
        grown, stress = trial_facts(garden, planting, entry, today, recorded, typical)
        judged = judge(entry, grown, stress, today) if ready(grown, today) else None
        return {
            **{key: getattr(planting, key) for key in ("id", "catalogue_key", "x", "y", "w", "h", "count")},
            "sown_on": planting.sown_on,
            "planted_out_on": planting.planted_out_on,
            **{key: getattr(entry, key) for key in ("name", "category", "model", "form", "look")},
            **asdict(grown),
            "stress": [asdict(one) for one in stress],
            "stressed": next((one.limit for one in stress if one.on == today), None),
            "verdict": judged.verdict if judged else None,
            "reasons": judged.reasons if judged else [],
        }

    # A plant since gone from the catalogue has nothing left to grow on, so its trial is not shown.
    shown = [(planting, entry) for planting in plantings if (entry := get(planting.catalogue_key)) and entry.growth]
    return {
        decoration_id: {"plantings": [out(*one) for one in shown if one[0].decoration_id == decoration_id]}
        for decoration_id in marked
    }
