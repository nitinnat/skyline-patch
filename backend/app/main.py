from fastapi import FastAPI

from app.garden.router import router as garden_router
from app.profiles.router import router as profiles_router

app = FastAPI(title="Garden")
app.include_router(garden_router, prefix="/api")
app.include_router(profiles_router, prefix="/api")


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
