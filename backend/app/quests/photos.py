import asyncio
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path as FilePath
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Path, UploadFile
from fastapi.responses import FileResponse
from PIL import Image, ImageOps
from starlette.concurrency import run_in_threadpool

from app.config import settings
from app.quests.metadata import Unreadable, clean

MEDIA_URL = "/media"
MAX_PHOTO_BYTES = 10 * 1024 * 1024
EXTENSIONS = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
STORED_NAME = r"^[0-9a-f]{32}\.(jpg|png|webp)$"
THUMB_SIDE = 640

router = APIRouter()
# One photo is checked against the quota and written at a time, so two uploads cannot both find room for one.
writing = asyncio.Lock()


def sniff(head: bytes) -> str | None:
    if head.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if head.startswith(b"RIFF") and head[8:12] == b"WEBP":
        return "image/webp"
    return None


def photo_url(name: str) -> str:
    return f"{MEDIA_URL}/{name}"


def media_bytes() -> int:
    return sum(entry.stat().st_size for entry in os.scandir(settings.media_dir) if entry.is_file())


async def save_photo(file: UploadFile) -> str:
    """Returns the stored file's name. The photo's metadata is stripped before anything is written, so the media
    folder never holds a location; one photo, at most 10 MB, is held in memory to do it. The extension follows the
    leading bytes, never the client's filename."""
    if file.size > MAX_PHOTO_BYTES:
        raise HTTPException(413, "Photos can be at most 10 MB.")
    kind = sniff(await file.read(12))
    if file.content_type not in EXTENSIONS or kind is None:
        raise HTTPException(415, "Photos must be JPEG, PNG or WebP.")
    await file.seek(0)
    try:
        cleaned = await run_in_threadpool(clean, kind, await file.read())
    except Unreadable:
        raise HTTPException(415, "The photo could not be read.") from None
    name = uuid4().hex + EXTENSIONS[kind]
    path = settings.media_dir / name
    async with writing:
        if await run_in_threadpool(media_bytes) + len(cleaned) > settings.media_quota_bytes:
            raise HTTPException(507, "The photo store is full.")
        try:
            with path.open("wb") as stored:
                await run_in_threadpool(stored.write, cleaned)
        except BaseException:
            path.unlink(missing_ok=True)
            raise
    return name


@asynccontextmanager
async def stored_photo(file: UploadFile) -> AsyncIterator[str]:
    """The file is written before its care log row commits; if anything after fails, the file goes too."""
    name = await save_photo(file)
    try:
        yield name
    except BaseException:
        (settings.media_dir / name).unlink(missing_ok=True)
        raise


def thumbnail(path: FilePath) -> FilePath:
    """Made from the stored photo, which holds no metadata but its orientation, on first asking and kept beside it.
    The thumbnail is turned upright and saved without even that. Written aside and moved into place, so a second
    request for it at the same moment never reads half a file."""
    thumb = path.parent / "thumbs" / path.name
    if thumb.is_file():
        return thumb
    thumb.parent.mkdir(exist_ok=True)
    with Image.open(path) as image:
        image.draft("RGB", (THUMB_SIDE, THUMB_SIDE))
        small = ImageOps.exif_transpose(image)
        small.thumbnail((THUMB_SIDE, THUMB_SIDE))
        partial = thumb.with_name(f"{uuid4().hex}.part")
        small.save(partial, image.format)
    os.replace(partial, thumb)
    return thumb


@router.get(MEDIA_URL + "/{name}")
async def read_photo(name: Annotated[str, Path(pattern=STORED_NAME)], thumb: bool = False) -> FileResponse:
    path = settings.media_dir / name
    if not path.is_file():
        raise HTTPException(404, "Photo not found.")
    if thumb:
        path = await run_in_threadpool(thumbnail, path)
    return FileResponse(path, headers={"X-Content-Type-Options": "nosniff"})
