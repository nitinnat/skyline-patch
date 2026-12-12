import asyncio
import re

from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse
from starlette.datastructures import MutableHeaders
from python_multipart.multipart import parse_options_header
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.pairing.access import (
    COOKIE,
    INGRESS_HEADER,
    SEEN_EVERY,
    Access,
    allowed_host,
    cross_site,
    from_laptop,
    paired_device,
)
from app.quests.photos import MAX_PHOTO_BYTES

PRIVATE = ("/api/", "/media/")
OPEN = ("/api/pairing", "/api/health")
PAIRING = "/api/pairing"
# Fetched by an <img> or a download link, which cannot add a header; read-only, and laptop-only where not public.
PLAIN_GETS = {"/api/health", "/api/pairing/phone.svg", "/api/pairing/ca.crt", "/api/pairing/ca.mobileconfig"}
# The game's own fetches send this header. A page on another site cannot add it without a CORS preflight, which
# nothing here answers, and a link or form cannot add it at all, so no navigation can trigger a write or a sync.
REQUEST_HEADER = "x-garden-request"
PHOTO_UPLOAD = re.compile(r"^/api/pots/[^/]+/photo$")
MAX_BODY_BYTES = MAX_PHOTO_BYTES + 64 * 1024
MAX_PAIRING_BYTES = 1024
UPLOADS_AT_ONCE = 2
UPLOAD_SECONDS = 60
BODY_SECONDS = 10
TOO_LARGE = "The request is too large."


async def refuse(scope: Scope, receive: Receive, send: Send, status: int, detail: str) -> None:
    await JSONResponse({"detail": detail}, status, headers={"Cache-Control": "no-store"})(scope, receive, send)


class Admission:
    """Decides who is asking before any route runs or any body is read: the laptop, a paired device, or nobody.
    Refuses unknown hosts, anything another site sends, and private paths for nobody. Private answers are never
    cached, so a removed phone cannot show them again."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        request = Request(scope)
        headers, state = request.headers, request.app.state
        if not allowed_host(headers.get("host", "")):
            return await refuse(scope, receive, send, 400, "Unknown host.")
        local = from_laptop(headers.get(INGRESS_HEADER), state.ingress_secret)
        if cross_site(headers.get("sec-fetch-site"), headers.get("origin"), headers.get("host"), local):
            return await refuse(scope, receive, send, 403, "Requests from other sites are refused.")
        path = scope["path"]
        if path.startswith("/api/") and path not in PLAIN_GETS and headers.get(REQUEST_HEADER) != "1":
            return await refuse(scope, receive, send, 403, "Requests must come from the game.")
        if path in PLAIN_GETS and scope["method"] not in ("GET", "HEAD"):
            return await refuse(scope, receive, send, 405, "Method not allowed.")
        access = Access.local if local else await device_access(request)
        scope.setdefault("state", {})["access"] = access
        if path.startswith(PRIVATE) and not path.startswith(OPEN) and access is Access.none:
            return await refuse(scope, receive, send, 401, "Pair this device first.")
        if not path.startswith(PRIVATE):
            return await self.app(scope, receive, send)

        async def private(message: Message) -> None:
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message).setdefault("Cache-Control", "private, no-store")
            await send(message)

        await self.app(scope, receive, private)


async def device_access(request: Request) -> Access:
    token = request.cookies.get(COOKIE)
    if token is None:
        return Access.none
    now = request.app.state.clock()
    async with request.app.state.sessions() as session:
        device = await paired_device(session, token, now)
        if device is None:
            return Access.none
        if now - device.last_seen >= SEEN_EVERY:
            device.last_seen = now
            await session.commit()
    return Access.paired


class LimitBody:
    """Caps a body before it is parsed or spooled to disk, whether or not it states its length: small for pairing,
    a photo's worth elsewhere. A body must arrive within BODY_SECONDS; an upload, which is the photo route or any
    multipart body as the form parser itself recognises one, gets UPLOAD_SECONDS and one of a few slots. Pairing is
    open to a device that is not paired, so it never counts as an upload, whatever it says it sends. Raising
    HTTPException from `receive` lets FastAPI answer it, where any other error becomes a 400."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.uploads = asyncio.Semaphore(UPLOADS_AT_ONCE)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = dict(scope["headers"])
        pairing = scope["path"].startswith(PAIRING)
        limit = MAX_PAIRING_BYTES if pairing else MAX_BODY_BYTES
        length = headers.get(b"content-length")
        if length is not None and int(length) > limit:
            return await refuse(scope, receive, send, 413, TOO_LARGE)
        media_type, _ = parse_options_header(headers.get(b"content-type", b""))
        now = asyncio.get_running_loop().time()
        if pairing or not (PHOTO_UPLOAD.match(scope["path"]) or media_type.startswith(b"multipart/")):
            return await self.app(scope, limited(receive, limit, now + BODY_SECONDS), send)
        if self.uploads.locked():
            return await refuse(scope, receive, send, 503, "Another upload is in progress. Try again in a moment.")
        async with self.uploads:
            await self.app(scope, limited(receive, limit, now + UPLOAD_SECONDS), send)


def limited(receive: Receive, limit: int, deadline: float) -> Receive:
    """Bounds the body only: once it has all arrived, later receives (a response listening for the client leaving)
    pass straight through."""
    received, complete = 0, False

    async def receive_within() -> Message:
        nonlocal received, complete
        if complete:
            return await receive()
        try:
            async with asyncio.timeout_at(deadline):
                message = await receive()
        except TimeoutError:
            raise HTTPException(408, "The request took too long to arrive.") from None
        received += len(message.get("body", b""))
        if received > limit:
            raise HTTPException(413, TOO_LARGE)
        complete = message["type"] != "http.request" or not message.get("more_body", False)
        return message

    return receive_within
