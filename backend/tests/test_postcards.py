import logging
import re
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select

from app.config import settings
from app.models import Garden, Postcard
from tests.conftest import DEFAULT_NOW

JPEG = b"\xff\xd8\xff\xe0" + bytes(64)
WEBP = b"RIFF" + (36).to_bytes(4, "little") + b"WEBP" + bytes(28)


async def send(client, body: bytes = WEBP, content_type: str = "image/webp", **fields: str):
    data = {"season": "autumn", "year": "2026", "kind": "season", **fields}
    return await client.post("/api/postcards", data=data, files={"file": ("postcard.webp", body, content_type)})


async def test_a_postcard_is_stored_with_the_photos_and_listed(client, session, garden, media_dir, caplog):
    caplog.set_level(logging.INFO, logger="app")

    r = await send(client)

    assert r.status_code == 201
    card = r.json()
    assert set(card) == {"id", "season", "year", "kind", "caption", "created_at", "photo_url"}
    assert (card["season"], card["year"], card["kind"]) == ("autumn", 2026, "season")
    name = card["photo_url"].removeprefix("/media/")
    assert re.fullmatch(r"[0-9a-f]{32}\.webp", name)
    assert (media_dir / name).read_bytes() == WEBP
    stored = await session.scalar(select(Postcard))
    assert (stored.garden_id, stored.photo_path, stored.created_at) == (garden.id, name, DEFAULT_NOW)
    assert (await client.get(card["photo_url"])).content == WEBP
    assert [m for m in caplog.messages if m.startswith("[postcard]")] == [
        f"[postcard] garden={garden.id} id={stored.id} kind=season season=2026-autumn file={name} bytes={len(WEBP)}"
    ]


async def test_postcards_come_back_in_date_order(client, garden, set_now, media_dir):
    await send(client, season="summer", kind="manual")
    set_now(DEFAULT_NOW + timedelta(days=80))
    await send(client, JPEG, "image/jpeg")
    set_now(DEFAULT_NOW + timedelta(days=1))
    await send(client, season="summer", kind="manual")

    listed = (await client.get("/api/postcards")).json()

    assert [(card["season"], card["kind"], card["created_at"][:10]) for card in listed] == [
        ("summer", "manual", "2026-01-15"),
        ("summer", "manual", "2026-01-16"),
        ("autumn", "season", "2026-04-05"),
    ]
    assert listed[2]["photo_url"].endswith(".jpg")


async def test_a_postcard_is_checked_like_any_photo(client, session, garden, media_dir):
    assert (await send(client, b"just some text", "text/plain")).status_code == 415
    assert (await send(client, b"")).status_code == 415
    assert (await send(client, WEBP + bytes(11 * 1024 * 1024))).status_code == 413
    assert (await send(client, season="monsoon")).status_code == 422
    assert (await send(client, kind="daily")).status_code == 422
    assert (await send(client, year="1999")).status_code == 422
    assert list(media_dir.iterdir()) == []
    assert await session.scalar(select(func.count()).select_from(Postcard)) == 0


async def test_a_postcard_counts_against_the_photo_quota(client, session, garden, media_dir, monkeypatch):
    monkeypatch.setattr(settings, "media_quota_bytes", len(WEBP) + 10)
    assert (await send(client)).status_code == 201

    assert (await send(client)).status_code == 507
    assert await session.scalar(select(func.count()).select_from(Postcard)) == 1
    assert len(list(media_dir.iterdir())) == 1


async def test_the_garden_remembers_the_season_last_seen(client, session, garden, caplog):
    caplog.set_level(logging.INFO, logger="app")
    assert (await client.get("/api/garden")).json()["season_seen"] is None

    assert (await client.post("/api/season/seen", json={"season": "2025-winter"})).status_code == 204

    assert await session.scalar(select(Garden.season_seen)) == "2025-winter"
    assert (await client.get("/api/garden")).json()["season_seen"] == "2025-winter"
    assert f"[season_seen] garden={garden.id} season=2025-winter" in caplog.messages


async def test_only_a_season_key_is_remembered(client, session, garden):
    for season in ("winter", "2026-monsoon", "26-spring", "2026-spring; drop"):
        assert (await client.post("/api/season/seen", json={"season": season})).status_code == 422
    assert await session.scalar(select(Garden.season_seen)) is None


@pytest.mark.parametrize(
    ("now", "latitude", "current"),
    [
        (datetime(2026, 1, 15, 18, tzinfo=UTC), 40.0, "2025-winter"),
        (datetime(2026, 12, 1, 3, tzinfo=UTC), 40.0, "2026-autumn"),
        (datetime(2026, 12, 1, 18, tzinfo=UTC), 40.0, "2026-winter"),
        (datetime(2027, 3, 1, 5, tzinfo=UTC), 40.0, "2026-winter"),
        (datetime(2027, 3, 1, 18, tzinfo=UTC), 40.0, "2027-spring"),
        (datetime(2026, 1, 15, 18, tzinfo=UTC), -33.0, "2025-summer"),
        (datetime(2026, 7, 15, 18, tzinfo=UTC), -33.0, "2026-winter"),
    ],
)
async def test_only_the_season_the_garden_is_in_is_remembered(client, session, garden, set_now, now, latitude, current):
    garden.latitude = latitude
    await session.commit()
    set_now(now)
    year, season = current.split("-")
    others = [f"{year}-{other}" for other in ("spring", "summer", "autumn", "winter") if other != season]

    for wrong in [*others, f"{int(year) + 1}-{season}", f"{int(year) - 1}-{season}"]:
        assert (await client.post("/api/season/seen", json={"season": wrong})).status_code == 409
    assert await session.scalar(select(Garden.season_seen)) is None

    assert (await client.post("/api/season/seen", json={"season": current})).status_code == 204
    assert await session.scalar(select(Garden.season_seen)) == current
