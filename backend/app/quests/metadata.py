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


JFIF, ICC_PROFILE, ADOBE = b"JFIF\x00", b"ICC_PROFILE\x00", b"Adobe"
JPEG_FRAMES = {0xC0, 0xC1, 0xC2}
JPEG_COPIED = JPEG_FRAMES | {0xC4, 0xDA, 0xDB, 0xDD}


def jpeg_segment(out: bytearray, marker: int, payload: bytes | memoryview) -> None:
    out += struct.pack(">BBH", 0xFF, marker, len(payload) + 2)
    out += payload


def clean_jpeg(data: bytes) -> bytes:
    """Kept application segments are rebuilt to their declared content: JFIF without its thumbnail, Adobe at its 12
    bytes, the colour profile cut at the size its header declares. Any marker a baseline or progressive picture does
    not need is unreadable."""
    view = memoryview(data)
    out = bytearray(b"\xff\xd8")
    pos, framed, scanned, exif_seen, icc_left = 2, False, False, False, None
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
            out += b"\xff\xd9"
            return bytes(out)
        (length,) = struct.unpack_from(">H", data, pos)
        start, end = pos + 2, pos + length
        if length < 2 or end > len(data):
            raise Unreadable
        if marker == 0xE1 and data.startswith(EXIF_HEADER, start, end) and not exif_seen:
            exif_seen = True
            if (value := orientation(data[start:end])) != 1:
                jpeg_segment(out, 0xE1, EXIF_HEADER + orientation_exif(value))
        elif marker == 0xE0 and length >= 16 and data.startswith(JFIF, start, end):
            jpeg_segment(out, 0xE0, data[start:start + 12] + b"\x00\x00")
        elif marker == 0xEE and length >= 14 and data.startswith(ADOBE, start, end):
            jpeg_segment(out, 0xEE, view[start:start + 12])
        elif marker == 0xE2 and length >= 16 and data.startswith(ICC_PROFILE, start, end):
            profile = start + 14
            if icc_left is None:
                (icc_left,) = struct.unpack_from(">I", view[profile:end])
            kept = min(end - profile, icc_left)
            icc_left -= kept
            jpeg_segment(out, 0xE2, view[start:profile + kept])
        elif marker in JPEG_COPIED:
            framed |= marker in JPEG_FRAMES
            out += view[pos - 2:end]
        elif not (0xE0 <= marker <= 0xEF or marker == 0xFE):
            raise Unreadable
        pos = end
        if marker == 0xDA:
            if not framed:
                raise Unreadable
            scanned = True
            end = entropy_end(data, pos)
            out += view[pos:end]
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
    view = memoryview(data)
    out = bytearray(PNG_SIGNATURE)
    pos, exif_seen = len(PNG_SIGNATURE), False
    while True:
        length, kind = struct.unpack_from(">I4s", data, pos)
        end = pos + 12 + length
        if end > len(data) or struct.unpack_from(">I", data, end - 4)[0] != zlib.crc32(view[pos + 4:end - 4]):
            raise Unreadable
        if kind == b"eXIf":
            if not exif_seen and (value := orientation(data[pos + 8:end - 4])) != 1:
                out += png_chunk(kind, orientation_exif(value))
            exif_seen = True
        elif kind in PNG_KEPT:
            out += view[pos:end]
        pos = end
        if kind == b"IEND":
            return bytes(out)


WEBP_KEPT = {b"VP8X", b"ICCP", b"ANIM", b"ANMF", b"ALPH", b"VP8 ", b"VP8L"}
VP8X_EXIF, VP8X_XMP = 0x08, 0x04


def clean_webp(data: bytes) -> bytes:
    (size,) = struct.unpack_from("<I", data, 4)
    if size % 2 or size < 12 or size + 8 > len(data) or data[8:12] != b"WEBP":
        raise Unreadable
    if data[12:16] not in {b"VP8X", b"VP8 ", b"VP8L"}:
        raise Unreadable
    extended = data[12:16] == b"VP8X"
    if extended and struct.unpack_from("<I", data, 16)[0] != 10:
        raise Unreadable
    view = memoryview(data)
    out = bytearray(b"RIFF\x00\x00\x00\x00WEBP")
    pos, exif_seen, oriented = 12, False, False
    while pos < size + 8:
        kind, length = struct.unpack_from("<4sI", data, pos)
        end = pos + 8 + length + length % 2
        if end > size + 8:
            raise Unreadable
        if kind == b"EXIF":
            if extended and not exif_seen and (value := orientation(data[pos + 8:end])) != 1:
                exif = orientation_exif(value)
                out += b"EXIF" + struct.pack("<I", len(exif)) + exif
                oriented = True
            exif_seen = True
        elif kind in WEBP_KEPT:
            out += view[pos:end]
        pos = end
    if extended:
        out[20] = out[20] & ~(VP8X_EXIF | VP8X_XMP) | (VP8X_EXIF if oriented else 0)
    struct.pack_into("<I", out, 4, len(out) - 8)
    return bytes(out)


CLEANERS = {"image/jpeg": clean_jpeg, "image/png": clean_png, "image/webp": clean_webp}
