from pathlib import Path
from typing import Annotated

from pydantic import StringConstraints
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
    # Sent to the push service with every notification, as its way to reach whoever runs this server (RFC 8292). The
    # default names nobody; a mailto: or https: address of the owner's choosing may replace it. Anything else is
    # refused at start, because a push service would refuse every note signed with it.
    push_contact: Annotated[str, StringConstraints(pattern=r"^(mailto:[^@\s]+@[^@\s]+|https://\S+)$")] = (
        "mailto:garden@example.com"
    )

    @property
    def lan_host_list(self) -> list[str]:
        return [host.strip() for host in self.lan_hosts.split(",") if host.strip()]


settings = Settings()
