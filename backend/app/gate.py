import asyncio
import re

from fastapi import HTTPException, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy import update
from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.models import PairedDevice
from app.pairing.access import (
    COOKIE,
    INGRESS_HEADER,
    SEEN_EVERY,
    Access,
    allowed_host,
    cross_site,
    from_laptop,
    paired_device,
    set_device_cookie,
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
UPLOADS = re.compile(r"^/api/((pots|plants)/[^/]+/photo|postcards)$")
MAX_UPLOAD_BYTES = MAX_PHOTO_BYTES + 64 * 1024
# The largest JSON body is a landscaping stroke of MAX_SPOTS spots, about 40 bytes each: some 330 KB.
MAX_JSON_BYTES = 512 * 1024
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
        if access is Access.none and COOKIE in request.cookies:
            send = forgetting(send)
        if path.startswith(PRIVATE) and not path.startswith(OPEN) and access is Access.none:
            return await refuse(scope, receive, send, 401, "Pair this device first.")
        if not path.startswith(PRIVATE):
            return await self.app(scope, receive, send)

        async def private(message: Message) -> None:
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message).setdefault("Cache-Control", "private, no-store")
            await send(message)

        await self.app(scope, receive, private)


def forgetting(send: Send) -> Send:
    """A refused device's 401 deletes its cookie, so the browser stops sending a token that will not be let in.
    Only the 401: a pairing answers 201 and sets the new cookie, which a deletion after it would undo."""
    deleted = Response()
    set_device_cookie(deleted, "", 0)

    async def send_forgetting(message: Message) -> None:
        if message["type"] == "http.response.start" and message["status"] == 401:
            MutableHeaders(scope=message).append("set-cookie", deleted.headers["set-cookie"])
        await send(message)

    return send_forgetting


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
            # The laptop may remove the device after the read: the update then matches no row, and it is refused.
            seen = await session.execute(update(PairedDevice).where(PairedDevice.id == device.id).values(last_seen=now))
            await session.commit()
            if seen.rowcount == 0:
                return Access.none
    return Access.paired


class LimitBody:
    """Caps a body before it is parsed or spooled to disk, whether or not it states its length: a photo's worth for
    the photo and postcard uploads, far less for every other body, and less still for pairing, which is open to a
    device that is not paired. A body must arrive within BODY_SECONDS; an upload gets UPLOAD_SECONDS and one of a
    few slots. Raising HTTPException from `receive` lets FastAPI answer it, where any other error becomes a 400."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.uploads = asyncio.Semaphore(UPLOADS_AT_ONCE)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path = scope["path"]
        upload = UPLOADS.match(path)
        limit = MAX_UPLOAD_BYTES if upload else MAX_PAIRING_BYTES if path.startswith(PAIRING) else MAX_JSON_BYTES
        length = dict(scope["headers"]).get(b"content-length")
        if length is not None and int(length) > limit:
            return await refuse(scope, receive, send, 413, TOO_LARGE)
        now = asyncio.get_running_loop().time()
        if not upload:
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
