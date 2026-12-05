import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.catalogue.router import router as catalogue_router
from app.db import SessionLocal
from app.deps import get_session
from app.farm.router import router as farm_router
from app.farm.service import reconcile_every_garden
from app.garden.router import router as garden_router
from app.pairing.access import UNSAFE_METHODS, allowed_host, cross_site, require_device
from app.pairing.router import router as pairing_router
from app.profiles.router import router as profiles_router
from app.quests.photos import MAX_PHOTO_BYTES
from app.quests.photos import router as photos_router
from app.quests.router import router as quests_router
from app.weather.router import router as weather_router

MAX_BODY_BYTES = MAX_PHOTO_BYTES + 64 * 1024
TOO_LARGE = "The request is too large."


class NoQueryStrings(logging.Filter):
    """Request URLs can hold the garden's coordinates or a town typed into the place search."""

    def filter(self, record: logging.LogRecord) -> bool:
        client, method, path, *rest = record.args
        record.args = (client, method, path.split("?", 1)[0], *rest)
        return True


# INFO for the app's own lines only: httpx logs each request URL at INFO, and the weather URL holds the coordinates.
logging.basicConfig()
logging.getLogger("app").setLevel(logging.INFO)
logging.getLogger("uvicorn.access").addFilter(NoQueryStrings())


class LimitBody:
    """Refuses a body over MAX_BODY_BYTES before it is parsed or spooled to disk, whether or not it states its
    length. Raising HTTPException from `receive` lets FastAPI answer it, where any other error becomes a 400."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        length = dict(scope["headers"]).get(b"content-length")
        if length is not None and int(length) > MAX_BODY_BYTES:
            return await JSONResponse({"detail": TOO_LARGE}, 413)(scope, receive, send)
        received = 0

        async def limited() -> Message:
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > MAX_BODY_BYTES:
                raise HTTPException(413, TOO_LARGE)
            return message

        await self.app(scope, limited, send)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    async with SessionLocal() as session:
        await reconcile_every_garden(session)
    async with httpx.AsyncClient() as http:
        app.state.http = http
        yield


app = FastAPI(title="Garden", lifespan=lifespan)
app.add_middleware(LimitBody)


@app.middleware("http")
async def guard(request: Request, call_next):
    if not allowed_host(request.headers.get("host", "")):
        return JSONResponse({"detail": "Unknown host."}, 400)
    if request.method in UNSAFE_METHODS and cross_site(request):
        return JSONResponse({"detail": "Requests from other sites are refused."}, 403)
    return await call_next(request)


paired = [Depends(require_device)]
for router in (garden_router, profiles_router, quests_router, farm_router, catalogue_router, weather_router):
    app.include_router(router, prefix="/api", dependencies=paired)
app.include_router(pairing_router, prefix="/api")
app.include_router(photos_router, dependencies=paired)


@app.get("/api/health")
async def health(session: AsyncSession = Depends(get_session)) -> dict[str, str]:
    try:
        await session.execute(text("SELECT 1"))
    except (DBAPIError, OSError):
        raise HTTPException(503, "The database cannot be reached.") from None
    return {"status": "ok"}
