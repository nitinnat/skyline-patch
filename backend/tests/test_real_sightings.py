from datetime import timedelta

from sqlalchemy import func, select

from app.models import Garden, Sighting
from tests.conftest import DEFAULT_NOW
from tests.photos import JPEG, NONE, metadata, photo


async def seen(client, kind="monarch", seen_on="2026-01-15", file=None):
    files = {"file": ("sighting.jpg", file, "image/jpeg")} if file else None
    return await client.post(f"/api/farm/sightings/{kind}/real", data={"seen_on": seen_on}, files=files)


async def test_a_real_sighting_is_counted_with_its_day_and_never_counts_as_the_farm_meeting_it(client, garden):
    response = await seen(client, seen_on="2026-01-12")

    assert response.status_code == 200
    assert response.json() == {
        "kind": "monarch",
        "first_seen_at": None,
        "real_count": 1,
        "real_last_seen_on": "2026-01-12",
        "real_photo_url": None,
    }


async def test_each_real_sighting_adds_one_and_the_last_seen_day_is_the_latest(client, garden):
    await seen(client, seen_on="2026-01-14")
    await seen(client, seen_on="2026-01-10")
    third = (await seen(client, seen_on="2026-01-15")).json()

    assert (third["real_count"], third["real_last_seen_on"]) == (3, "2026-01-15")


async def test_meeting_on_the_farm_and_seeing_for_real_share_one_row_and_keep_both_records(client, session, garden, set_now):
    await seen(client, kind="blue_jay")
    set_now(DEFAULT_NOW + timedelta(hours=1))
    met = (await client.post("/api/farm/sightings/blue_jay")).json()
    again = (await seen(client, kind="blue_jay")).json()

    assert met["first_seen_at"] == "2026-01-15T19:00:00Z" and met["real_count"] == 1
    assert again["first_seen_at"] == "2026-01-15T19:00:00Z" and again["real_count"] == 2
    assert await session.scalar(select(func.count()).select_from(Sighting)) == 1


async def test_a_real_sighting_can_be_on_any_day_up_to_the_gardens_today(client, session, garden):
    tomorrow = await seen(client, seen_on="2026-01-16")
    too_old = await seen(client, seen_on="1999-12-31")
    not_a_day = await seen(client, seen_on="soon")

    assert tomorrow.status_code == 422 and tomorrow.json() == {"detail": "A sighting can't be after today."}
    assert too_old.status_code == 422 and not_a_day.status_code == 422
    assert await session.scalar(select(func.count()).select_from(Sighting)) == 0


async def test_only_known_kinds_are_seen_and_nothing_is_stored_for_another(client, session, garden, media_dir):
    response = await seen(client, kind="dodo", file=JPEG)

    assert response.status_code == 404 and response.json() == {"detail": "Visitor not found."}
    assert await session.scalar(select(func.count()).select_from(Sighting)) == 0
    assert list(media_dir.iterdir()) == []


async def test_a_sighting_photo_is_stored_without_its_metadata(client, garden, media_dir):
    saved = (await seen(client, file=photo("JPEG", tagged=True))).json()

    stored = list(media_dir.iterdir())
    assert len(stored) == 1 and saved["real_photo_url"] == f"/media/{stored[0].name}"
    assert metadata(stored[0].read_bytes()) == NONE
    assert (await client.get(saved["real_photo_url"])).status_code == 200


async def test_a_new_photo_takes_the_place_of_the_last_and_a_sighting_without_one_keeps_it(client, garden, media_dir):
    first = (await seen(client, file=JPEG)).json()["real_photo_url"]
    kept = (await seen(client)).json()["real_photo_url"]
    second = (await seen(client, file=JPEG)).json()["real_photo_url"]

    assert kept == first and second != first
    assert [path.name for path in media_dir.iterdir()] == [second.removeprefix("/media/")]


async def test_a_sighting_photo_must_be_a_picture_and_a_refused_one_saves_nothing(client, session, garden, media_dir):
    response = await seen(client, file=b"not a picture")

    assert response.status_code == 415
    assert await session.scalar(select(func.count()).select_from(Sighting)) == 0
    assert list(media_dir.iterdir()) == []


async def test_a_real_sighting_after_today_leaves_no_photo_behind(client, garden, media_dir):
    assert (await seen(client, seen_on="2026-01-20", file=JPEG)).status_code == 422
    assert list(media_dir.iterdir()) == []


async def test_seeing_for_real_pays_nothing(client, session, garden):
    await seen(client)

    assert await session.scalar(select(Garden.coins).where(Garden.id == garden.id)) == 0


async def test_seen_for_real_needs_a_garden(client):
    response = await seen(client)

    assert response.status_code == 404 and response.json() == {"detail": "No garden yet."}


async def test_a_bird_seen_only_for_real_is_not_met_for_the_projects(client, garden):
    assert (await seen(client, "american_robin")).status_code == 200

    r = await client.get("/api/projects")

    assert r.status_code == 200, r.text
    [bird_table] = [project for project in r.json() if project["key"] == "bird_table"]
    assert bird_table["steps"][0]["have"] == 0
