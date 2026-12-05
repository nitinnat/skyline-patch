from pathlib import Path

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str
    test_database_url: str | None = None
    media_dir: Path = Path("/data/media")
    media_quota_bytes: int = 2 * 1024**3
    weather_base_url: str = "https://api.open-meteo.com"


settings = Settings()
