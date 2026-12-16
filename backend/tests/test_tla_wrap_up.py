"""Conformance with specs/wrap_up: when the day is due a summing up and when it is marked seen, replayed against the
real wrap-up routes. The page's side, when it hands the card over, is mirrored here as the spec has it and replayed
against the page's own code in frontend/src/farm/wrapUp.tla.test.ts."""

from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from sqlalchemy import delete, select, update

from app.models import Garden, Quest, QuestKind, QuestStatus
from tests.tla import load
from tests.tla_requests import follow

GRAPH = Path(__file__).parent / "wrap_up.tla.json"
ZONE = ZoneInfo("America/Chicago")
MAX_DAY, MAX_JOBS = 2, 2
FIRST = date(2026, 1, 15)


class Day:
    def __init__(self, client, session, set_now, garden, pot, plant) -> None:
        self.client, self.session, self.set_now = client, session, set_now
        self.garden, self.pot, self.plant = garden, pot, plant

    def clock(self) -> None:
        self.set_now(datetime.combine(FIRST + timedelta(days=self.day - 1), datetime.min.time(), ZONE)
                     + timedelta(hours=19 if self.evening else 10))

    async def reset(self, _: dict) -> None:
        self.day, self.evening, self.handed_on, self.busy = 1, False, 0, False
        self.clock()
        await self.session.execute(delete(Quest))
        await self.session.execute(update(Garden).values(wrap_up_on=None))
        await self.session.commit()

    async def jobs(self, status: QuestStatus) -> list[Quest]:
        today = FIRST + timedelta(days=self.day - 1)
        return (await self.session.scalars(select(Quest).where(Quest.day == today, Quest.status == status))).all()

    async def hand(self) -> None:
        self.handed_on = self.day
        if (await self.client.get("/api/wrap-up")).json()["show"]:
            await self.client.post("/api/wrap-up/seen")

    async def step(self, action: dict) -> None:
        opened, done = await self.jobs(QuestStatus.open), await self.jobs(QuestStatus.done)
        match action["type"]:
            case "job" if len(opened) + len(done) < MAX_JOBS:
                self.session.add(Quest(
                    garden_id=self.garden.id, day=FIRST + timedelta(days=self.day - 1), kind=(QuestKind.water, QuestKind.protect)[len(opened) + len(done)],
                    pot_id=self.pot.id, plant_id=self.plant.id, reason="Look", reward_coins=5,
                ))
            case "answer" if opened:
                opened[0].status = QuestStatus.done
            case "evening":
                self.evening = True
                self.clock()
            case "day" if self.day < MAX_DAY:
                self.day, self.evening = self.day + 1, False
                self.clock()
            case "busy":
                self.busy = action["busy"]
            case "auto" if not self.busy and self.handed_on != self.day:
                if (await self.client.get("/api/wrap-up")).json()["show"]:
                    await self.hand()
            case "sumUp" if not opened and done:
                await self.hand()
        await self.session.commit()

    async def view(self) -> dict:
        wrap = (await self.client.get("/api/wrap-up")).json()
        seen = await self.session.scalar(select(Garden.wrap_up_on).execution_options(populate_existing=True))
        return {
            "day": self.day, "evening": self.evening, "open": len(await self.jobs(QuestStatus.open)),
            "answered": wrap["answered"], "seenOn": seen and (seen - FIRST).days + 1 or 0,
            "handedOn": self.handed_on, "busy": self.busy,
        }


async def test_the_wrap_up_follows_the_spec(client, session, set_now, garden, pot, plant):
    day = Day(client, session, set_now, garden, pot, plant)

    replayed = await follow(load(GRAPH), day.reset, day.step, day.view)

    assert (replayed["states"], replayed["transitions"], replayed["ignored"]) == (108, 357, 507)
