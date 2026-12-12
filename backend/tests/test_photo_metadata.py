import os
from io import BytesIO

import pytest
from PIL import Image

import app.dev.clean_photos
from app.dev.clean_photos import main as clean_photos
from app.quests.metadata import clean
from tests.photos import (
    JPEG, NONE, PNG, SIZE, STAND_IN_GPS, WEBP, metadata, opened, photo, tagged_exif, upright_size
)

FORMATS = [("JPEG", "image/jpeg"), ("PNG", "image/png"), ("WEBP", "image/webp")]
FORMAT_IDS = ["jpeg", "png", "webp"]


async def upload(client, route: str, pot, plant, body: bytes, content_type: str):
    files = {"file": ("photo", body, content_type)}
    if route == "postcard":
        data = {"season": "autumn", "year": "2026", "kind": "season"}
        return await client.post("/api/postcards", data=data, files=files)
    url = f"/api/pots/{pot.id}/photo" if route == "pot" else f"/api/plants/{plant.id}/photo"
    return await client.post(url, files=files)


def stored(media_dir, response) -> bytes:
    return (media_dir / response.json()["photo_url"].removeprefix("/media/")).read_bytes()


def test_the_fixtures_carry_the_stand_in_location():
    for fmt, _ in FORMATS:
        tagged = metadata(photo(fmt, tagged=True))
        assert tagged["gps"] == STAND_IN_GPS and tagged["camera"] and tagged["text"]


@pytest.mark.parametrize("route", ["pot", "plant", "postcard"])
@pytest.mark.parametrize(("fmt", "content_type"), FORMATS, ids=FORMAT_IDS)
async def test_every_upload_is_stored_without_its_location(client, pot, plant, media_dir, route, fmt, content_type):
    r = await upload(client, route, pot, plant, photo(fmt, tagged=True), content_type)

    assert r.status_code == 201
    kept = stored(media_dir, r)
    assert metadata(kept) == NONE
    assert opened(kept).size == SIZE
    assert (await client.get(r.json()["photo_url"])).content == kept


@pytest.mark.parametrize(("fmt", "content_type"), FORMATS, ids=FORMAT_IDS)
async def test_a_turned_photo_stays_the_right_way_up(client, pot, plant, media_dir, fmt, content_type):
    turned = photo(fmt, tagged=True, orientation=6)

    kept = stored(media_dir, await upload(client, "pot", pot, plant, turned, content_type))

    assert metadata(kept) == NONE
    assert opened(kept).getexif()[0x0112] == 6
    assert upright_size(kept) == upright_size(turned) == SIZE[::-1]


def variant(fmt: str, mode: str, **options) -> bytes:
    image = Image.linear_gradient("L").resize((40, 30)).convert(mode)
    frames = {"save_all": True, "append_images": [image.rotate(90)]} if options.pop("animated", False) else {}
    out = BytesIO()
    image.save(out, fmt, exif=tagged_exif(), **frames, **options)
    return out.getvalue()


@pytest.mark.parametrize(
    ("body", "content_type"),
    [
        pytest.param(variant("JPEG", "RGB", progressive=True), "image/jpeg", id="progressive jpeg"),
        pytest.param(variant("JPEG", "RGB", restart_marker_blocks=1), "image/jpeg", id="jpeg with restart markers"),
        pytest.param(variant("JPEG", "CMYK"), "image/jpeg", id="cmyk jpeg"),
        pytest.param(variant("JPEG", "L", icc_profile=b"stand-in profile"), "image/jpeg", id="jpeg with a profile"),
        pytest.param(variant("PNG", "P", transparency=0), "image/png", id="palette png"),
        pytest.param(variant("PNG", "RGBA", animated=True), "image/png", id="animated png"),
        pytest.param(variant("WEBP", "RGBA", lossless=True), "image/webp", id="lossless webp with alpha"),
        pytest.param(variant("WEBP", "RGB", animated=True), "image/webp", id="animated webp"),
    ],
)
async def test_stripping_leaves_the_picture_itself_alone(client, pot, plant, media_dir, body, content_type):
    kept = stored(media_dir, await upload(client, "pot", pot, plant, body, content_type))

    assert metadata(body)["gps"] == STAND_IN_GPS and metadata(kept) == NONE
    before, after = opened(body), opened(kept)
    assert (after.mode, after.size, after.info.get("icc_profile")) == (before.mode, before.size,
                                                                       before.info.get("icc_profile"))
    for frame in range(getattr(before, "n_frames", 1)):
        before.seek(frame)
        after.seek(frame)
        assert after.tobytes() == before.tobytes()


@pytest.mark.parametrize(("body", "content_type"), [(JPEG, "image/jpeg"), (PNG, "image/png"), (WEBP, "image/webp")],
                         ids=FORMAT_IDS)
async def test_a_photo_with_nothing_to_strip_is_stored_as_sent(client, pot, plant, media_dir, body, content_type):
    assert stored(media_dir, await upload(client, "pot", pot, plant, body, content_type)) == body


@pytest.mark.parametrize(
    ("body", "content_type"),
    [
        pytest.param(JPEG + photo("JPEG", tagged=True), "image/jpeg", id="jpeg with a second picture"),
        pytest.param(PNG + photo("PNG", tagged=True), "image/png", id="png with data after its end"),
    ],
)
async def test_anything_after_the_picture_is_dropped(client, pot, plant, media_dir, body, content_type):
    kept = stored(media_dir, await upload(client, "pot", pot, plant, body, content_type))

    assert kept in (JPEG, PNG)


def segment(marker: int, payload: bytes) -> bytes:
    return bytes([0xFF, marker]) + (len(payload) + 2).to_bytes(2, "big") + payload


def after_start(*segments: bytes) -> bytes:
    return JPEG[:2] + b"".join(segments) + JPEG[2:]


def test_kept_jpeg_segments_carry_only_what_they_declare():
    jfif = b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01"
    adobe = b"Adobe\x00\x64\x00\x00\x00\x00\x01"
    profile = (20).to_bytes(4, "big") + bytes(16)
    sent = after_start(
        segment(0xE0, jfif + b"\x02\x01" + b"\xaa" * 6),
        segment(0xEE, adobe + b"Stand-in"),
        segment(0xE2, b"ICC_PROFILE\x00\x01\x02" + profile[:12]),
        segment(0xE2, b"ICC_PROFILE\x00\x02\x02" + profile[12:] + b"Stand-in"),
    )

    kept = clean("image/jpeg", sent)

    assert kept == after_start(
        segment(0xE0, jfif + b"\x00\x00"),
        segment(0xEE, adobe),
        segment(0xE2, b"ICC_PROFILE\x00\x01\x02" + profile[:12]),
        segment(0xE2, b"ICC_PROFILE\x00\x02\x02" + profile[12:]),
    )
    assert opened(kept).info["icc_profile"] == profile and clean("image/jpeg", kept) == kept


def corrupt_crc(data: bytes) -> bytes:
    return data[:29] + bytes([data[29] ^ 0xFF]) + data[30:]


@pytest.mark.parametrize(
    ("body", "content_type"),
    [
        pytest.param(photo("JPEG", tagged=True)[:-200], "image/jpeg", id="truncated jpeg"),
        pytest.param(b"\xff\xd8\xff\xe1\xff\xff" + bytes(64), "image/jpeg", id="jpeg segment longer than the file"),
        pytest.param(b"\xff\xd8\xff\xd9", "image/jpeg", id="jpeg with no picture"),
        pytest.param(b"\xff\xd8\xff\xe0" + bytes(32), "image/jpeg", id="jpeg of zeros"),
        pytest.param(after_start(segment(0xF0, b"Stand-in")), "image/jpeg", id="jpeg with an unknown marker"),
        pytest.param(after_start(segment(0xC8, b"Stand-in")), "image/jpeg", id="jpeg with a reserved frame"),
        pytest.param(photo("PNG", tagged=True)[:-12], "image/png", id="png without its end"),
        pytest.param(corrupt_crc(PNG), "image/png", id="png with a damaged chunk"),
        pytest.param(photo("WEBP", tagged=True)[:-20], "image/webp", id="truncated webp"),
        pytest.param(b"RIFF" + (36).to_bytes(4, "little") + b"WEBP" + bytes(28), "image/webp", id="webp of zeros"),
    ],
)
async def test_a_photo_that_cannot_be_read_is_refused(client, pot, plant, media_dir, body, content_type):
    r = await upload(client, "pot", pot, plant, body, content_type)

    assert r.status_code == 415 and r.json() == {"detail": "The photo could not be read."}
    assert list(media_dir.iterdir()) == []


def test_the_cleanup_cleans_stored_photos_once_and_says_only_how_many(media_dir, capsys):
    tagged = {f"{index:032x}.{ext}": photo(fmt, tagged=True, orientation=3)
              for index, (fmt, ext) in enumerate([("JPEG", "jpg"), ("PNG", "png"), ("WEBP", "webp")])}
    untouched = {f"{'c' * 32}.png": PNG, f"{'d' * 32}.jpg": b"\xff\xd8\xff\xe0" + bytes(32), "notes.txt": b"40, -100"}
    for name, data in (tagged | untouched).items():
        (media_dir / name).write_bytes(data)
        os.chmod(media_dir / name, 0o640)
    (media_dir / ".incoming").mkdir()
    (media_dir / ".incoming" / f"{'e' * 32}.jpg").write_bytes(photo("JPEG", tagged=True))

    clean_photos([])
    dry = capsys.readouterr().out
    assert all((media_dir / name).read_bytes() == data for name, data in tagged.items())

    clean_photos(["--write"])
    first = capsys.readouterr().out
    clean_photos(["--write"])
    second = capsys.readouterr().out

    for name, data in tagged.items():
        kept = (media_dir / name).read_bytes()
        assert metadata(kept) == NONE and upright_size(kept) == upright_size(data) == SIZE
        assert (media_dir / name).stat().st_mode & 0o777 == 0o640
    assert all((media_dir / name).read_bytes() == data for name, data in untouched.items())
    assert sorted(path.name for path in media_dir.iterdir()) == sorted([*tagged, *untouched, ".incoming"])
    assert metadata((media_dir / ".incoming" / f"{'e' * 32}.jpg").read_bytes())["gps"] == STAND_IN_GPS
    assert dry.splitlines() == [
        "Photos checked: 5", "Already clean: 1", "Would clean: 3", "Could not be read, left as they are: 1",
        "Deleted while this ran, skipped: 0", "Would remove temporary files an earlier run left: 0",
        "Nothing was changed. Run again with --write to clean them.",
    ]
    assert first.splitlines() == [
        "Photos checked: 5", "Already clean: 1", "Cleaned: 3", "Could not be read, left as they are: 1",
        "Deleted while this ran, skipped: 0", "Removed temporary files an earlier run left: 0",
    ]
    assert second.splitlines() == [
        "Photos checked: 5", "Already clean: 4", "Cleaned: 0", "Could not be read, left as they are: 1",
        "Deleted while this ran, skipped: 0", "Removed temporary files an earlier run left: 0",
    ]


def test_the_cleanup_removes_its_leftovers_and_never_writes_through_a_link(media_dir, tmp_path_factory, capsys):
    outside = tmp_path_factory.mktemp("outside") / "elsewhere.txt"
    outside.write_bytes(b"not a photo")
    os.chmod(outside, 0o600)
    first, second = f"{'0' * 32}.jpg", f"{'1' * 32}.jpg"
    for name in (first, second):
        (media_dir / name).write_bytes(photo("JPEG", tagged=True))
    (media_dir / f".{first}.cleaning").write_bytes(b"half a photo")
    (media_dir / f".{second}.cleaning").symlink_to(outside)

    with pytest.raises(SystemExit):
        clean_photos(["--write"])

    assert metadata((media_dir / first).read_bytes()) == NONE
    assert not (media_dir / f".{first}.cleaning").exists()
    assert metadata((media_dir / second).read_bytes())["gps"] == STAND_IN_GPS
    assert (media_dir / f".{second}.cleaning").is_symlink()
    assert outside.read_bytes() == b"not a photo" and outside.stat().st_mode & 0o777 == 0o600


def test_the_cleanup_skips_a_photo_deleted_while_it_runs(media_dir, monkeypatch, capsys):
    names = [f"{index:032x}.jpg" for index in range(3)]
    for name in names:
        (media_dir / name).write_bytes(photo("JPEG", tagged=True))
    original = app.dev.clean_photos.clean

    def clean_while_deleting(kind, data):
        for name in names[:2]:
            (media_dir / name).unlink(missing_ok=True)
        return original(kind, data)

    monkeypatch.setattr(app.dev.clean_photos, "clean", clean_while_deleting)
    clean_photos(["--write"])

    assert sorted(path.name for path in media_dir.iterdir()) == names[2:]
    assert metadata((media_dir / names[2]).read_bytes()) == NONE
    assert capsys.readouterr().out.splitlines() == [
        "Photos checked: 2", "Already clean: 0", "Cleaned: 1", "Could not be read, left as they are: 0",
        "Deleted while this ran, skipped: 1", "Removed temporary files an earlier run left: 0",
    ]
