from io import BytesIO

from PIL import Image, ImageOps, PngImagePlugin

GPS_IFD, EXIF_IFD, BODY_SERIAL, ORIENTATION = 0x8825, 0x8769, 0xA431, 0x0112
STAND_IN_GPS = {1: "N", 2: (40.0, 0.0, 0.0), 3: "W", 4: (100.0, 0.0, 0.0)}
XMP = (
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
    '<rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="40,0.0N" '
    'exif:GPSLongitude="100,0.0W"/></rdf:RDF></x:xmpmeta>'
)
SIZE = (6, 4)


def tagged_exif() -> Image.Exif:
    exif = Image.Exif()
    exif[0x010F], exif[0x0110] = "Stand-in Camera Co", "Stand-in Model"
    exif.get_ifd(EXIF_IFD)[BODY_SERIAL] = "SN-0000"
    exif.get_ifd(GPS_IFD).update(STAND_IN_GPS)
    return exif


def photo(fmt: str, *, tagged: bool = False, orientation: int | None = None) -> bytes:
    """A small picture; tagged, it carries the stand-in location, a camera, a serial number and XMP, as phones do."""
    exif = tagged_exif() if tagged else Image.Exif()
    extra = {}
    if tagged:
        if fmt == "PNG":
            info = PngImagePlugin.PngInfo()
            info.add_itxt("XML:com.adobe.xmp", XMP)
            info.add_text("Comment", "Taken at 40, -100")
            extra["pnginfo"] = info
        else:
            extra["xmp"] = XMP.encode()
    if orientation:
        exif[ORIENTATION] = orientation
    if tagged or orientation:
        extra["exif"] = exif
    out = BytesIO()
    Image.new("RGB", SIZE, "green").save(out, fmt, **extra)
    return out.getvalue()


def opened(data: bytes) -> Image.Image:
    image = Image.open(BytesIO(data))
    image.load()
    return image


def metadata(data: bytes) -> dict:
    """What a reader can still learn from a stored photo, beyond its pixels and how it is turned."""
    image = opened(data)
    exif = image.getexif()
    return {
        "exif": {tag: value for tag, value in exif.items() if tag != ORIENTATION},
        "gps": dict(exif.get_ifd(GPS_IFD)),
        "camera": dict(exif.get_ifd(EXIF_IFD)),
        "text": sorted({"xmp", "XML:com.adobe.xmp", "Comment"} & set(image.info)),
    }


NONE = {"exif": {}, "gps": {}, "camera": {}, "text": []}


def upright_size(data: bytes) -> tuple[int, int]:
    return ImageOps.exif_transpose(opened(data)).size


PNG, JPEG, WEBP = photo("PNG"), photo("JPEG"), photo("WEBP")
