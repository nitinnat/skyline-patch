import logging

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.catalogue.router import router as catalogue_router
from app.config import settings
from app.farm.router import router as farm_router
from app.garden.router import router as garden_router
from app.profiles.router import router as profiles_router
from app.quests.photos import MEDIA_URL
from app.quests.router import router as quests_router
from app.weather.router import router as weather_router

# INFO for the app's own lines only: httpx logs each request URL at INFO, and the weather URL holds the coordinates.
logging.basicConfig()
logging.getLogger("app").setLevel(logging.INFO)

app = FastAPI(title="Garden")
app.include_router(garden_router, prefix="/api")
app.include_router(profiles_router, prefix="/api")
app.include_router(quests_router, prefix="/api")
app.include_router(farm_router, prefix="/api")
app.include_router(catalogue_router, prefix="/api")
app.include_router(weather_router, prefix="/api")
media = StaticFiles(directory=settings.media_dir)
app.mount(MEDIA_URL, media)


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
