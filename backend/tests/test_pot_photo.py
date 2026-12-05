import asyncio
import logging
import re
from datetime import date

import pytest
from sqlalchemy import func, select

from app.config import settings
from app.models import CareLog, Garden, LogAction, Quest, QuestKind, QuestStatus
from app.quests import photos, router
from tests.conftest import DEFAULT_NOW

PNG = b"\x89PNG\r\n\x1a\n" + bytes(32)
JPEG = b"\xff\xd8\xff\xe0" + bytes(32)
WEBP = b"RIFF" + (36).to_bytes(4, "little") + b"WEBP" + bytes(28)


async def snap(client, pot_id: int, body: bytes = PNG, content_type: str = "image/png", name: str = "leaf.png"):
    return await client.post(f"/api/pots/{pot_id}/photo", files={"file": (name, body, content_type)})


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
        f"[pot_photo] pot={pot.id} plant=None log={log.id} file={url.removeprefix('/media/')} bytes={len(PNG)}"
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

    assert (await session.execute(select(Garden.coins, Garden.xp))).one() == (0, 0)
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


async def test_a_stored_photo_is_served_as_its_format(client, pot, media_dir):
    url = (await snap(client, pot.id)).json()["photo_url"]

    served = await client.get(url)

    assert served.content == PNG and served.headers["content-type"] == "image/png"


@pytest.mark.parametrize(
    ("body", "content_type", "extension"),
    [(JPEG, "image/jpeg", "jpg"), (PNG, "image/png", "png"), (WEBP, "image/webp", "webp")],
    ids=["jpeg", "png", "webp"],
)
async def test_the_extension_follows_the_format(client, pot, media_dir, body, content_type, extension):
    r = await snap(client, pot.id, body, content_type, name="../../etc/passwd.exe")

    assert re.fullmatch(rf"/media/[0-9a-f]{{32}}\.{extension}", r.json()["photo_url"])
    assert (media_dir / r.json()["photo_url"].removeprefix("/media/")).read_bytes() == body


@pytest.mark.parametrize(
    ("body", "content_type"),
    [
        pytest.param(b"<html><script>alert(1)</script></html>", "image/png", id="text declared as an image"),
        pytest.param(PNG, "text/html", id="image declared as text"),
        pytest.param(b"GIF89a" + bytes(32), "image/gif", id="another image format"),
        pytest.param(b"RIFF" + bytes(4) + b"WAVE" + bytes(28), "image/webp", id="another riff file"),
        pytest.param(b"", "image/png", id="empty"),
    ],
)
async def test_a_photo_must_be_a_known_image(client, session, pot, media_dir, body, content_type):
    r = await snap(client, pot.id, body, content_type)

    assert r.status_code == 415 and r.json() == {"detail": "Photos must be JPEG, PNG or WebP."}
    assert list(media_dir.iterdir()) == []
    assert await session.scalar(select(func.count()).select_from(CareLog)) == 0


async def test_a_photo_at_the_size_limit_is_kept(client, pot, media_dir):
    limit = 10 * 1024 * 1024

    r = await snap(client, pot.id, PNG + bytes(limit - len(PNG) + 1))
    assert (await snap(client, pot.id, PNG + bytes(limit - len(PNG)))).status_code == 201

    assert r.status_code == 413 and r.json() == {"detail": "Photos can be at most 10 MB."}
    assert [path.stat().st_size for path in media_dir.iterdir()] == [limit]


async def test_a_photo_whose_entry_fails_to_save_leaves_no_file(failing_client, pot, media_dir, monkeypatch):
    async def fails(*args):
        raise RuntimeError("the database went away")

    monkeypatch.setattr(router, "add_pot_photo", fails)

    assert (await snap(failing_client, pot.id)).status_code == 500

    assert list(media_dir.iterdir()) == []


async def test_a_full_photo_store_refuses_more(client, pot, media_dir, monkeypatch):
    monkeypatch.setattr(settings, "media_quota_bytes", 100)
    (media_dir / f"{'d' * 32}.png").write_bytes(bytes(90))

    r = await snap(client, pot.id)

    assert r.status_code == 507 and r.json() == {"detail": "The photo store is full."}
    assert len(list(media_dir.iterdir())) == 1


async def test_two_uploads_at_the_quota_boundary_store_one(client, pot, media_dir, monkeypatch):
    monkeypatch.setattr(settings, "media_quota_bytes", len(PNG) + 10)

    first, second = await asyncio.gather(snap(client, pot.id), snap(client, pot.id))

    assert sorted([first.status_code, second.status_code]) == [201, 507]
    assert len(list(media_dir.iterdir())) == 1


async def test_a_photo_that_fails_while_being_written_leaves_no_file(failing_client, pot, media_dir, monkeypatch):
    run_in_threadpool = photos.run_in_threadpool

    async def disk_full(func, *args):
        if getattr(func, "__name__", "") == "write":
            raise OSError("No space left on device")
        return await run_in_threadpool(func, *args)

    monkeypatch.setattr(photos, "run_in_threadpool", disk_full)

    assert (await snap(failing_client, pot.id)).status_code == 500

    assert list(media_dir.iterdir()) == []
