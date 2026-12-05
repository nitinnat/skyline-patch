from pathlib import Path

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str
    test_database_url: str
    media_dir: Path = Path("/data/media")
    weather_base_url: str = "https://api.open-meteo.com"


settings = Settings()
