from uuid import uuid4

from fastapi import HTTPException, UploadFile

from app.config import settings

MEDIA_URL = "/media"
MAX_PHOTO_BYTES = 10 * 1024 * 1024
CHUNK_BYTES = 1024 * 1024
EXTENSIONS = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}


def sniff(head: bytes) -> str | None:
    if head.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if head.startswith(b"RIFF") and head[8:12] == b"WEBP":
        return "image/webp"
    return None


async def save_photo(file: UploadFile) -> str:
    """Returns the stored file's name. The framework has already spooled the upload to disk, so only a chunk at a
    time is held in memory. The extension follows the leading bytes, never the client's filename."""
    if file.size > MAX_PHOTO_BYTES:
        raise HTTPException(413, "Photos can be at most 10 MB.")
    kind = sniff(await file.read(12))
    if file.content_type not in EXTENSIONS or kind is None:
        raise HTTPException(415, "Photos must be JPEG, PNG or WebP.")
    name = uuid4().hex + EXTENSIONS[kind]
    await file.seek(0)
    with (settings.media_dir / name).open("wb") as stored:
        while chunk := await file.read(CHUNK_BYTES):
            stored.write(chunk)
    return name
