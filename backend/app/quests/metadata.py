"""Removes what a photo says about where and with what it was taken, without decoding its pixels. Each format's
segments are read against a list of the ones a picture needs to display; everything else (EXIF, XMP, IPTC, text,
comments, maker data, extra images after the end) is dropped. Of EXIF only the orientation is kept, so a photo stays
the right way up. A file whose structure does not hold together raises Unreadable and is never stored."""

import struct
import zlib

ORIENTATION = 0x0112
EXIF_HEADER = b"Exif\x00\x00"


class Unreadable(Exception):
    pass


def clean(kind: str, data: bytes) -> bytes:
    try:
        return CLEANERS[kind](data)
    except (IndexError, struct.error) as error:
        raise Unreadable from error


def orientation(tiff: bytes) -> int:
    """The EXIF orientation, or 1 when there is none or the EXIF cannot be read: it is dropped either way."""
    tiff = tiff.removeprefix(EXIF_HEADER)
    try:
        order = {b"II": "<", b"MM": ">"}[tiff[:2]]
        (ifd,) = struct.unpack_from(order + "I", tiff, 4)
        (count,) = struct.unpack_from(order + "H", tiff, ifd)
        for entry in range(ifd + 2, ifd + 2 + 12 * count, 12):
            tag, kind, _, value = struct.unpack_from(order + "HHIH", tiff, entry)
            if tag == ORIENTATION and kind == 3:
                return value if 2 <= value <= 8 else 1
    except (KeyError, struct.error):
        pass
    return 1


def orientation_exif(value: int) -> bytes:
    return b"MM\x00\x2a\x00\x00\x00\x08\x00\x01" + struct.pack(">HHIHH", ORIENTATION, 3, 1, value, 0) + bytes(4)


JPEG_KEPT_APP = {0xE0: b"JFIF\x00", 0xE2: b"ICC_PROFILE\x00", 0xEE: b"Adobe"}
JPEG_FRAMES = {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF}


def clean_jpeg(data: bytes) -> bytes:
    out = [b"\xff\xd8"]
    pos, framed, scanned, exif_seen = 2, False, False, False
    while True:
        if data[pos] != 0xFF:
            raise Unreadable
        while data[pos] == 0xFF:
            pos += 1
        marker = data[pos]
        pos += 1
        if marker == 0xD9:
            if not (framed and scanned):
                raise Unreadable
            out.append(b"\xff\xd9")
            return b"".join(out)
        (length,) = struct.unpack_from(">H", data, pos)
        end = pos + length
        if length < 2 or end > len(data):
            raise Unreadable
        payload = data[pos + 2:end]
        if marker == 0xE1 and payload.startswith(EXIF_HEADER) and not exif_seen:
            exif_seen = True
            if (value := orientation(payload)) != 1:
                exif = EXIF_HEADER + orientation_exif(value)
                out.append(b"\xff\xe1" + struct.pack(">H", len(exif) + 2) + exif)
        elif 0xE0 <= marker <= 0xEF:
            if (prefix := JPEG_KEPT_APP.get(marker)) and payload.startswith(prefix):
                out.append(data[pos - 2:end])
        elif marker != 0xFE:
            if 0xD0 <= marker <= 0xD8 or marker == 0x01:
                raise Unreadable
            framed |= marker in JPEG_FRAMES
            out.append(data[pos - 2:end])
        pos = end
        if marker == 0xDA:
            if not framed:
                raise Unreadable
            scanned = True
            end = entropy_end(data, pos)
            out.append(data[pos:end])
            pos = end


def entropy_end(data: bytes, pos: int) -> int:
    """Where a scan's coded data ends: the first 0xFF that is neither a stuffed byte nor a restart marker."""
    while True:
        pos = data.find(b"\xff", pos)
        if pos < 0 or pos + 1 >= len(data):
            raise Unreadable
        following = data[pos + 1]
        if following != 0 and not 0xD0 <= following <= 0xD7:
            return pos
        pos += 2


PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
PNG_KEPT = {
    b"IHDR", b"PLTE", b"IDAT", b"IEND", b"tRNS", b"cHRM", b"gAMA", b"iCCP", b"sBIT", b"sRGB", b"cICP", b"mDCV",
    b"cLLI", b"bKGD", b"pHYs", b"acTL", b"fcTL", b"fdAT",
}


def png_chunk(kind: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))


def clean_png(data: bytes) -> bytes:
    if not data.startswith(PNG_SIGNATURE) or data[12:16] != b"IHDR":
        raise Unreadable
    out = [PNG_SIGNATURE]
    pos = len(PNG_SIGNATURE)
    while True:
        length, kind = struct.unpack_from(">I4s", data, pos)
        end = pos + 12 + length
        body = data[pos + 8:end - 4]
        if end > len(data) or struct.unpack_from(">I", data, end - 4)[0] != zlib.crc32(kind + body):
            raise Unreadable
        if kind == b"eXIf":
            if (value := orientation(body)) != 1:
                out.append(png_chunk(kind, orientation_exif(value)))
        elif kind in PNG_KEPT:
            out.append(data[pos:end])
        pos = end
        if kind == b"IEND":
            return b"".join(out)


WEBP_KEPT = {b"VP8X", b"ICCP", b"ANIM", b"ANMF", b"ALPH", b"VP8 ", b"VP8L"}
VP8X_EXIF, VP8X_XMP = 0x08, 0x04


def clean_webp(data: bytes) -> bytes:
    (size,) = struct.unpack_from("<I", data, 4)
    if size % 2 or size + 8 > len(data) or data[8:12] != b"WEBP":
        raise Unreadable
    chunks = []
    pos = 12
    while pos < size + 8:
        kind, length = struct.unpack_from("<4sI", data, pos)
        end = pos + 8 + length + length % 2
        if end > size + 8:
            raise Unreadable
        chunks.append((kind, data[pos:end]))
        pos = end
    if not chunks or chunks[0][0] not in {b"VP8X", b"VP8 ", b"VP8L"}:
        raise Unreadable
    extended = chunks[0][0] == b"VP8X"
    out = []
    for kind, chunk in chunks:
        if kind == b"EXIF" and extended and (value := orientation(chunk[8:])) != 1:
            exif = orientation_exif(value)
            out.append(b"EXIF" + struct.pack("<I", len(exif)) + exif)
        elif kind in WEBP_KEPT:
            out.append(chunk)
    if extended:
        flags = out[0][8] & ~(VP8X_EXIF | VP8X_XMP) | (VP8X_EXIF if any(c.startswith(b"EXIF") for c in out) else 0)
        out[0] = out[0][:8] + bytes([flags]) + out[0][9:]
    body = b"WEBP" + b"".join(out)
    return b"RIFF" + struct.pack("<I", len(body)) + body


CLEANERS = {"image/jpeg": clean_jpeg, "image/png": clean_png, "image/webp": clean_webp}
