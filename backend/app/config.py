from pathlib import Path

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str
    test_database_url: str | None = None
    media_dir: Path = Path("/data/media")
    media_quota_bytes: int = 2 * 1024**3
    weather_base_url: str = "https://api.open-meteo.com"
    # The CA's key stays in the backend's own volume; the frontend sees only tls_dir.
    ca_dir: Path = Path("/data/ca")
    tls_dir: Path = Path("/data/tls")
    # The laptop's names on the home network, comma separated: its .local name and private addresses.
    lan_hosts: str = ""

    @property
    def lan_host_list(self) -> list[str]:
        return [host.strip() for host in self.lan_hosts.split(",") if host.strip()]


settings = Settings()
