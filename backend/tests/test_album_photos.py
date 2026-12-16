from contextlib import contextmanager
from datetime import date
from io import BytesIO

import pytest
from PIL import Image
from sqlalchemy import event

from app.models import Area, AreaKind, CareLog, LogAction, Plant, Pot, PotSize, Stage, Sun
from tests.conftest import DEFAULT_NOW
from tests.photos import NONE, ORIENTATION, metadata, upright_size
from tests.test_journal import at, log, photo
from tests.test_pairing import phone  # noqa: F401


async def photos(client, **params) -> dict:
    r = await client.get("/api/photos", params=params)
    assert r.status_code == 200, r.text
    return r.json()


def shot(name: str, day: str, plant: dict | None, area: dict | None, stage: Stage | None = None) -> dict:
    url = f"/media/{photo(name)}"
    return {
        "url": url, "thumb_url": f"{url}?thumb=1", "day": day, "plant": plant, "pot": None, "area": area, "stage": stage,
        "batch": None,
    }


def shown(body: dict) -> list[dict]:
    return [{key: value for key, value in p.items() if key != "id"} for p in body["photos"]]


@pytest.fixture
async def mint(session, pot, plant):
    mint = Plant(pot_id=pot.id, care_profile_id=plant.care_profile_id, name="Mint", stage=Stage.seedling,
                 created_at=at(date(2025, 6, 1)))
    session.add(mint)
    await session.commit()
    return mint


async def test_every_photo_of_the_garden_newest_first_with_its_plant_and_area(
    client, session, garden, area, pot, other_pot, plant
):
    plant.created_at = at(date(2025, 1, 1))
    await session.commit()
    await log(session, pot, LogAction.stage_changed, at(date(2025, 3, 1)), plant, Stage.growing)
    await log(session, pot, LogAction.photo, at(date(2025, 3, 2)), plant, photo=photo("a"))
    await log(session, pot, LogAction.photo, at(date(2025, 5, 9)), photo=photo("b"))
    await log(session, other_pot, LogAction.photo, at(date(2025, 7, 4)), photo=photo("c"))
    await log(session, pot, LogAction.watered, at(date(2025, 7, 5)))
    plant.stage = Stage.dormant
    plant.removed_at, plant.removed_reason = at(date(2025, 8, 1)), "removed"
    await session.commit()

    body = await photos(client)

    basil, balcony = {"id": plant.id, "name": "basil"}, {"id": area.id, "name": "Balcony"}
    assert shown(body) == [
        shot("c", "2025-07-04", None, balcony),
        shot("b", "2025-05-09", basil, balcony, Stage.growing),
        shot("a", "2025-03-02", basil, balcony, Stage.growing),
    ]
    assert (body["next_offset"], body["plants"], body["pots"], body["areas"]) == (None, [basil], [], [balcony])


async def test_a_pot_photo_names_a_plant_only_when_it_was_the_one_plant_on_the_pot(
    client, session, garden, area, pot, plant, mint
):
    plant.created_at = at(date(2025, 1, 1))
    await session.commit()
    await log(session, pot, LogAction.photo, at(date(2025, 5, 1)), photo=photo("a"))
    await log(session, pot, LogAction.grew, at(date(2025, 6, 1)), plant, Stage.blooming)
    await log(session, pot, LogAction.photo, at(date(2025, 6, 2)), photo=photo("b"))

    shots = (await photos(client))["photos"]
    assert [(p["plant"], p["stage"]) for p in shots] == [(None, None), ({"id": plant.id, "name": "basil"}, None)]


async def test_a_photo_of_a_pot_with_several_plants_is_filed_under_that_pot_by_their_names(
    client, session, garden, area, pot, plant, mint
):
    plant.created_at = at(date(2025, 1, 1))
    await session.commit()
    await log(session, pot, LogAction.photo, at(date(2025, 5, 1)), photo=photo("a"))
    await log(session, pot, LogAction.photo, at(date(2025, 6, 2)), photo=photo("b"))
    await log(session, pot, LogAction.photo, at(date(2025, 6, 3)), plant, photo=photo("c"))

    body = await photos(client)
    by_pot = await photos(client, pot=pot.id)

    shared = {"id": pot.id, "name": "basil, Mint"}
    assert [(p["plant"], p["pot"]) for p in body["photos"]] == [
        ({"id": plant.id, "name": "basil"}, None), (None, shared), ({"id": plant.id, "name": "basil"}, None),
    ]
    assert body["pots"] == [shared]
    assert [p["url"] for p in by_pot["photos"]] == [f"/media/{photo('b')}"]


@pytest.mark.parametrize(
    ("action", "destination", "earlier"),
    [
        (LogAction.grew, Stage.seedling, Stage.dormant),
        (LogAction.grew, Stage.blooming, None),
        (LogAction.stage_changed, Stage.growing, Stage.blooming),
        (LogAction.stage_changed, Stage.dormant, None),
    ],
)
async def test_stage_uses_log_order_and_only_reverses_unambiguous_changes(
    client, session, garden, pot, plant, action, destination, earlier,
):
    when = at(date(2025, 6, 1))
    await log(session, pot, LogAction.photo, when, plant, photo=photo("a"))
    await log(session, pot, action, when, plant, destination)
    await log(session, pot, LogAction.photo, when, plant, photo=photo("b"))
    await log(session, pot, LogAction.stage_changed, when, plant, Stage.seedling)

    first = await photos(client, limit=1)
    second = await photos(client, limit=1, offset=first["next_offset"])
    assert [(page["photos"][0]["url"], page["photos"][0]["stage"]) for page in (first, second)] == [
        (f"/media/{photo('b')}", destination), (f"/media/{photo('a')}", earlier),
    ]


async def test_a_sown_plants_stage_follows_named_photos_but_not_ambiguous_pot_photos(
    client, session, garden, pot, other_pot, plant,
):
    tray_area = Area(garden_id=garden.id, name="Nursery", width_ft=4, depth_ft=4, sun=Sun.S, rain_reaches=True,
                     sort_order=1, kind=AreaKind.nursery)
    session.add(tray_area)
    await session.flush()
    pot.area_id = tray_area.id
    plant.created_at = at(date(2025, 5, 1))
    await session.commit()
    await log(session, pot, LogAction.sown, plant.created_at, plant)
    await log(session, pot, LogAction.photo, at(date(2025, 5, 2)), plant, photo=photo("a"))
    await log(session, pot, LogAction.photo, at(date(2025, 5, 2)), photo=photo("b"))
    await log(session, other_pot, LogAction.photo, at(date(2025, 5, 3)), photo=photo("c"))
    plant.pot_id = other_pot.id
    await log(session, other_pot, LogAction.potted_up, at(date(2025, 5, 4)), plant)
    await log(session, other_pot, LogAction.photo, at(date(2025, 5, 5)), photo=photo("d"))

    assert [(p["url"], p["stage"]) for p in (await photos(client))["photos"]] == [
        (f"/media/{photo('d')}", Stage.seedling), (f"/media/{photo('c')}", None),
        (f"/media/{photo('b')}", None), (f"/media/{photo('a')}", Stage.seedling),
    ]


async def test_photos_page_by_a_bounded_limit(client, session, garden, pot, plant):
    for i in range(5):
        await log(session, pot, LogAction.photo, at(date(2025, 1, 1 + i)), plant, photo=photo("abcde"[i]))

    first = await photos(client, limit=2)
    second = await photos(client, limit=2, offset=first["next_offset"])
    last = await photos(client, limit=2, offset=second["next_offset"])

    assert [[p["day"] for p in page["photos"]] for page in (first, second, last)] == [
        ["2025-01-05", "2025-01-04"], ["2025-01-03", "2025-01-02"], ["2025-01-01"],
    ]
    assert (first["next_offset"], second["next_offset"], last["next_offset"]) == (2, 4, None)
    assert all(p["stage"] is None for page in (first, second, last) for p in page["photos"])


@pytest.mark.parametrize(
    "params",
    [{"limit": 0}, {"limit": 101}, {"offset": -1}, {"offset": 2**31}, {"plant": 0}, {"area": 2**31}, {"plant": "x"}, {"pot": -1}],
)
async def test_out_of_range_paging_or_filters_are_refused(client, garden, params):
    assert (await client.get("/api/photos", params=params)).status_code == 422


async def test_photos_narrow_to_one_plant_or_one_area(client, session, garden, area, pot, plant, mint):
    plant.created_at = at(date(2025, 1, 1))
    porch = Area(garden_id=garden.id, name="Porch", width_ft=4, depth_ft=4, sun=Sun.S, rain_reaches=True, sort_order=1)
    session.add(porch)
    await session.flush()
    far_pot = Pot(area_id=porch.id, x=0, y=0, size=PotSize.M, created_at=DEFAULT_NOW)
    session.add(far_pot)
    await session.commit()
    await log(session, pot, LogAction.photo, at(date(2025, 6, 2)), plant, photo=photo("a"))
    await log(session, pot, LogAction.photo, at(date(2025, 6, 3)), mint, photo=photo("b"))
    await log(session, far_pot, LogAction.photo, at(date(2025, 6, 4)), photo=photo("c"))

    by_plant = await photos(client, plant=mint.id)
    by_area = await photos(client, area=porch.id)

    assert [p["url"] for p in by_plant["photos"]] == [f"/media/{photo('b')}"]
    assert [p["url"] for p in by_area["photos"]] == [f"/media/{photo('c')}"]
    assert by_plant["plants"] == [{"id": plant.id, "name": "basil"}, {"id": mint.id, "name": "Mint"}]
    assert by_plant["areas"] == [{"id": area.id, "name": "Balcony"}, {"id": porch.id, "name": "Porch"}]


async def test_plants_of_one_name_in_different_areas_are_told_apart_in_the_filter(client, session, garden, pot, plant):
    porch = Area(garden_id=garden.id, name="Porch", width_ft=4, depth_ft=4, sun=Sun.S, rain_reaches=True, sort_order=1)
    session.add(porch)
    await session.flush()
    far_pot = Pot(area_id=porch.id, x=0, y=0, size=PotSize.M, created_at=DEFAULT_NOW)
    session.add(far_pot)
    await session.flush()
    far = Plant(pot_id=far_pot.id, care_profile_id=plant.care_profile_id, name="basil", stage=Stage.growing)
    session.add(far)
    await session.commit()
    await log(session, pot, LogAction.photo, at(date(2025, 6, 2)), plant, photo=photo("a"))
    await log(session, far_pot, LogAction.photo, at(date(2025, 6, 3)), far, photo=photo("b"))

    assert (await photos(client))["plants"] == [
        {"id": plant.id, "name": "basil (Balcony)"}, {"id": far.id, "name": "basil (Porch)"}
    ]


async def test_a_garden_without_photos_has_an_empty_page(client, session, garden, pot, plant):
    await log(session, pot, LogAction.watered, at(date(2025, 6, 2)))

    assert await photos(client) == {"photos": [], "next_offset": None, "plants": [], "pots": [], "areas": []}


@contextmanager
def statements(session):
    seen = []

    def count(*_):
        seen.append(1)

    engine = session.bind.sync_engine
    event.listen(engine, "before_cursor_execute", count)
    try:
        yield seen
    finally:
        event.remove(engine, "before_cursor_execute", count)


async def test_a_page_costs_the_same_queries_however_many_plants_it_shows(client, session, garden, area, pot, plant):
    await log(session, pot, LogAction.photo, at(date(2025, 6, 1)), plant, photo=photo("a"))
    with statements(session) as one:
        await photos(client)
    for i in range(12):
        other = Pot(area_id=area.id, x=2 + i, y=0, size=PotSize.M, created_at=DEFAULT_NOW)
        session.add(other)
        await session.flush()
        grown = Plant(pot_id=other.id, care_profile_id=plant.care_profile_id, name=f"Plant {i}", stage=Stage.growing)
        session.add(grown)
        await session.flush()
        session.add(CareLog(garden_id=garden.id, pot_id=other.id, plant_id=grown.id, action=LogAction.photo,
                            photo_path=photo("b"), created_at=at(date(2025, 6, 2))))
    await session.commit()

    with statements(session) as many:
        assert len((await photos(client))["photos"]) == 13

    assert len(many) == len(one)


async def test_photos_are_refused_without_the_usual_guard(client, phone, garden, media_dir):  # noqa: F811
    (media_dir / photo("a")).write_bytes(b"")

    for path in ("/api/photos", f"/media/{photo('a')}?thumb=1"):
        r = await phone.get(path)
        assert r.status_code == 401 and r.json() == {"detail": "Pair this device first."}, path
    cross = await client.get("/api/photos", headers={"sec-fetch-site": "cross-site"})
    plain = await client.get("/api/photos", headers={"x-garden-request": "0"})
    assert (cross.status_code, plain.status_code) == (403, 403)


def turned_jpeg(size: tuple[int, int], orientation: int) -> bytes:
    exif = Image.Exif()
    exif[ORIENTATION] = orientation
    out = BytesIO()
    Image.new("RGB", size, "green").save(out, "JPEG", exif=exif)
    return out.getvalue()


async def test_a_thumbnail_is_small_upright_and_bare_and_the_original_is_untouched(client, garden, media_dir):
    original, name = turned_jpeg((1600, 1200), 6), f"{'a' * 32}.jpg"
    (media_dir / name).write_bytes(original)

    thumb = await client.get(f"/media/{name}?thumb=1")
    again = await client.get(f"/media/{name}?thumb=1")
    full = await client.get(f"/media/{name}")

    assert thumb.status_code == 200 and thumb.headers["content-type"] == "image/jpeg"
    assert upright_size(thumb.content) == (480, 640)
    assert metadata(thumb.content) == NONE
    assert again.content == thumb.content
    assert full.content == original == (media_dir / name).read_bytes()
