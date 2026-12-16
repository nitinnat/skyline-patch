from datetime import date

from sqlalchemy import select

from app.gate import UPLOADS
from app.kitchen.models import PantryItem
from app.models import Garden, LogAction
from tests.photos import NONE, PNG, STAND_IN_GPS, metadata, photo
from tests.test_journal import at, log
from tests.test_kitchen_book import book, make
from tests.test_larder import planted


async def made(client, session, pot) -> int:
    tomato = await planted(client, session, pot, "tomato")
    await log(session, pot, LogAction.picked, at(date(2026, 7, 1)), tomato, amount=30)
    r = await make(client, "tomato-sauce", "tomato")
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def real(client, batch_id: int, body: bytes | None = None, content_type: str = "image/png"):
    files = None if body is None else {"file": ("jar.png", body, content_type)}
    return await client.post(f"/api/kitchen/batches/{batch_id}/real", files=files)


async def test_a_batch_made_for_real_with_no_photo_gilds_its_page(client, session, pot, caplog):
    caplog.set_level("INFO", logger="app")
    first = await made(client, session, pot)
    second = (await make(client, "tomato-sauce", "tomato")).json()
    second, today = second["id"], second["made_on"]

    r = await real(client, second)

    assert r.status_code == 201, r.text
    assert r.json() == {"id": second, "produce": "Tomato", "made_on": today, "made_real_on": today, "photo_url": None}
    page = (await book(client))["tomato-sauce"]
    assert [(batch["id"], batch["made_real_on"]) for batch in page["made"]] == [(first, None), (second, today)]
    jars = (await client.get("/api/kitchen/pantry")).json()
    assert [jar["made_real"] for jar in jars] == [False, True]
    assert (await client.get("/api/photos")).json()["photos"] == []
    assert "[make_real]" in caplog.text


async def test_the_photo_is_stripped_and_shows_in_the_album_labelled_as_the_batch(client, session, pot, media_dir):
    batch_id = await made(client, session, pot)
    tagged = photo("PNG", tagged=True)

    r = await real(client, batch_id, tagged)

    assert r.status_code == 201, r.text
    url = r.json()["photo_url"]
    kept = (media_dir / url.removeprefix("/media/")).read_bytes()
    assert metadata(tagged)["gps"] == STAND_IN_GPS and metadata(kept) == NONE
    [shot] = (await client.get("/api/photos")).json()["photos"]
    assert {k: shot[k] for k in ("url", "batch", "plant", "pot", "area", "stage")} == {
        "url": url, "batch": "Tomato sauce", "plant": None, "pot": None, "area": None, "stage": None,
    }
    assert (await client.get("/api/photos", params={"area": 1})).json()["photos"] == []


async def test_a_batch_is_made_for_real_once_and_pays_nothing(client, session, pot, media_dir):
    batch_id = await made(client, session, pot)

    assert (await real(client, batch_id, PNG)).status_code == 201
    assert (await real(client, batch_id)).status_code == 409
    assert (await real(client, batch_id, PNG)).status_code == 409

    assert len(list(media_dir.iterdir())) == 1
    assert (await session.execute(select(Garden.coins, Garden.xp))).one() == (0, 0)


async def test_an_unknown_batch_or_a_bad_photo_marks_nothing(client, session, pot, media_dir):
    batch_id = await made(client, session, pot)

    assert (await real(client, batch_id + 1)).status_code == 404
    assert (await real(client, 0)).status_code == 422
    assert (await real(client, batch_id, b"not a photo", "text/plain")).status_code == 415

    item = await session.scalar(select(PantryItem))
    await session.refresh(item)
    assert (item.made_real_at, item.photo_path) == (None, None)
    assert list(media_dir.iterdir()) == []


def test_a_batch_photo_is_let_through_the_gate_as_a_photo_not_a_json_body():
    assert UPLOADS.match("/api/kitchen/batches/7/real")
    assert not UPLOADS.match("/api/kitchen/batches/7/real/x")
