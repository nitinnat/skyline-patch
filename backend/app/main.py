import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.animals.router import router as animals_router
from app.beds.router import router as beds_router
from app.catalogue.router import router as catalogue_router
from app.config import settings
from app.db import SessionLocal, engine
from app.deps import get_now, get_session
from app.farm.router import router as farm_router
from app.farm.service import reconcile_every_garden
from app.garden.router import router as garden_router
from app.gate import Admission, LimitBody
from app.greenhouse.router import router as greenhouse_router
from app.hens.router import router as hens_router
from app.hive.router import router as hive_router
from app.journal.propagation import router as propagation_router
from app.journal.router import router as journal_router
from app.journal.year_book import router as year_book_router
from app.kitchen.router import router as kitchen_router
from app.moths.router import router as moths_router
from app.local_tls import ensure_local_tls
from app.models import Garden
from app.pairing.router import router as pairing_router
from app.plans.router import router as plans_router
from app.postcards.router import router as postcards_router
from app.profiles.router import router as profiles_router
from app.projects.router import router as projects_router
from app.push.router import router as push_router
from app.push.shelter import keep_watch
from app.quests.photos import router as photos_router
from app.quests.router import router as quests_router
from app.restoration.router import router as restoration_router
from app.trials.router import router as trials_router
from app.schema import ensure_schema
from app.weather.router import router as weather_router
from app.wood.router import router as wood_router
from app.workshop.rack_router import router as rack_router
from app.workshop.router import router as workshop_router


class NoQueryStrings(logging.Filter):
    """Request URLs can hold the garden's coordinates or a town typed into the place search."""

    def filter(self, record: logging.LogRecord) -> bool:
        client, method, path, *rest = record.args
        record.args = (client, method, path.split("?", 1)[0], *rest)
        return True


# INFO for the app's own lines only: httpx logs each request URL at INFO. The weather URL holds the coordinates and
# a push endpoint is a secret, so httpx is held at WARNING whatever the root logger is set to.
logging.basicConfig()
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("app").setLevel(logging.INFO)
logging.getLogger("uvicorn.access").addFilter(NoQueryStrings())
logger = logging.getLogger("app.main")
TLS_CHECK_SECONDS = 12 * 3600


def renew_tls() -> str:
    return ensure_local_tls(settings.ca_dir, settings.tls_dir, settings.lan_host_list, get_now())


async def keep_tls_current() -> None:
    """The server certificate is checked twice a day, so a long-running laptop renews it before it expires."""
    while True:
        await asyncio.sleep(TLS_CHECK_SECONDS)
        try:
            await run_in_threadpool(renew_tls)
        except Exception:
            logger.exception("[local_tls] renewal check failed")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.ingress_secret = renew_tls()
    renewing = asyncio.create_task(keep_tls_current())
    app.state.schema_refusal = await ensure_schema(engine)
    if app.state.schema_refusal is None:
        async with SessionLocal() as session:
            await reconcile_every_garden(session)
            gardens = (await session.scalars(select(Garden.id).order_by(Garden.id))).all()
            if len(gardens) > 1:
                logger.warning("[gardens] %s gardens exist (ids %s); the game uses garden %s", len(gardens), gardens,
                               gardens[0])
    async with httpx.AsyncClient() as http:
        app.state.http = http
        watching = asyncio.create_task(keep_watch(app))
        yield
        watching.cancel()
    renewing.cancel()


app = FastAPI(title="Garden", lifespan=lifespan)
# Until start-up has made the secret, nothing counts as the laptop.
app.state.ingress_secret = None
app.state.schema_refusal = None
app.state.sessions = SessionLocal
app.state.clock = get_now
app.add_middleware(LimitBody)
app.add_middleware(Admission)

for router in (garden_router, profiles_router, quests_router, farm_router, catalogue_router, weather_router,
               pairing_router, journal_router, postcards_router, greenhouse_router, beds_router, push_router,
               projects_router, kitchen_router, propagation_router, hive_router, hens_router, moths_router, restoration_router,
               trials_router, year_book_router, workshop_router, rack_router, plans_router, wood_router, animals_router):
    app.include_router(router, prefix="/api")
app.include_router(photos_router)


@app.exception_handler(RequestValidationError)
async def refuse_without_echo(request: Request, exc: RequestValidationError) -> JSONResponse:
    """The default reply echoes each refused value, which can be private text, and a lone surrogate in it cannot
    be encoded at all."""
    detail = [{"type": error["type"], "loc": error["loc"], "msg": error["msg"]} for error in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": detail})


@app.get("/api/health")
async def health(session: AsyncSession = Depends(get_session)) -> dict[str, str]:
    try:
        await session.execute(text("SELECT 1"))
    except (DBAPIError, OSError):
        logger.warning("[health] the database cannot be reached", exc_info=True)
        raise HTTPException(503, "The database cannot be reached.") from None
    return {"status": "ok"}
