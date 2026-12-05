import logging
import re
from datetime import date

from sqlalchemy import func, select

from app.models import CareLog, Garden, LogAction, Quest, QuestKind, QuestStatus
from tests.conftest import DEFAULT_NOW

PNG = b"\x89PNG\r\n\x1a\n" + bytes(32)


async def snap(client, pot_id: int, body: bytes = PNG, content_type: str = "image/png"):
    return await client.post(f"/api/pots/{pot_id}/photo", files={"file": ("leaf.png", body, content_type)})


async def test_a_photo_of_a_pot_at_any_time(client, session, pot, plant, media_dir, caplog):
    caplog.set_level(logging.INFO, logger="app")

    r = await snap(client, pot.id)

    assert r.status_code == 201
    assert set(r.json()) == {"log_id", "photo_url"}
    url = r.json()["photo_url"]
    assert re.fullmatch(r"/media/[0-9a-f]{32}\.png", url)
    assert (media_dir / url.removeprefix("/media/")).read_bytes() == PNG
    log = await session.scalar(select(CareLog).where(CareLog.id == r.json()["log_id"]))
    assert (log.pot_id, log.plant_id, log.quest_id, log.action, log.created_at) == (
        pot.id, None, None, LogAction.photo, DEFAULT_NOW
    )
    assert [m for m in caplog.messages if m.startswith("[pot_photo]")] == [
        f"[pot_photo] pot={pot.id} log={log.id} file={url.removeprefix('/media/')} bytes={len(PNG)}"
    ]


async def test_the_photo_shows_in_the_pots_history(client, pot, plant, media_dir):
    url = (await snap(client, pot.id)).json()["photo_url"]

    [entry] = (await client.get(f"/api/pots/{pot.id}/history")).json()

    assert (entry["action"], entry["photo_url"], entry["plant_name"], entry["note"]) == ("photo", url, None, None)


async def test_a_photo_pays_nothing_and_leaves_quests_alone(client, session, garden, pot, plant, media_dir):
    session.add(Quest(garden_id=garden.id, day=date(2026, 1, 15), kind=QuestKind.water, pot_id=pot.id,
                      plant_id=plant.id, reason="Because.", reward_coins=10))
    await session.commit()

    await snap(client, pot.id)

    assert await session.scalar(select(Garden.coins)) == 0
    assert await session.scalar(select(Quest.status)) is QuestStatus.open
    today = (await client.get("/api/today")).json()
    assert [quest["kind"] for quest in today["quests"] if quest["status"] == "open"] == ["water", "look_in"]


async def test_a_photo_is_checked_like_any_other(client, session, pot, media_dir):
    assert (await snap(client, pot.id, b"just some text", "text/plain")).status_code == 415
    assert (await snap(client, pot.id, PNG + bytes(11 * 1024 * 1024))).status_code == 413
    assert list(media_dir.iterdir()) == []
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0


async def test_only_a_live_pot_takes_a_photo(client, session, pot, media_dir):
    assert (await snap(client, 99)).status_code == 404
    await client.delete(f"/api/pots/{pot.id}")

    assert (await snap(client, pot.id)).status_code == 404
    assert list(media_dir.iterdir()) == []
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0
