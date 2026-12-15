import logging
import time
from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import Connection, text
from sqlalchemy.ext.asyncio import AsyncEngine
from starlette.concurrency import run_in_threadpool

logger = logging.getLogger("app.schema")
BACKEND = Path(__file__).resolve().parents[1]
CONFIG = Config(BACKEND / "alembic.ini")
CONFIG.set_main_option("script_location", str(BACKEND / "alembic"))
# env.py would otherwise replace the server's logging set-up with alembic.ini's.
CONFIG.attributes["configure_logger"] = False
SCRIPTS = ScriptDirectory.from_config(CONFIG)
HEAD = SCRIPTS.get_current_head()
KNOWN = {script.revision for script in SCRIPTS.walk_revisions()}
# Held while one process upgrades, so a second one starting at the same time waits and then finds nothing to do.
LOCK = 464_001


def database_revision(connection: Connection) -> str | None:
    return MigrationContext.configure(connection).get_current_revision()


async def ensure_schema(engine: AsyncEngine) -> str | None:
    """Brings a database that is behind the code up to the code's head, forward only. Returns why the game must not
    serve when the database is ahead of the code or at a revision it does not know, which it leaves untouched."""
    async with engine.connect() as connection:
        await connection.execution_options(isolation_level="AUTOCOMMIT")
        if await connection.run_sync(database_revision) == HEAD:
            return None
        await connection.execute(text("SELECT pg_advisory_lock(:key)"), {"key": LOCK})
        try:
            found = await connection.run_sync(database_revision)
            if found is not None and found not in KNOWN:
                logger.error("[schema] the database is at %s, which this code does not know (its newest is %s); "
                             "refusing to serve until the code has %s", found, HEAD, found)
                return f"schema {found}, code {HEAD}"
            if found != HEAD:
                started = time.monotonic()
                # env.py runs its own event loop, which cannot start inside the server's.
                await run_in_threadpool(command.upgrade, CONFIG, "head")
                logger.info("[schema] upgraded %s -> %s in %d ms", found or "an empty database", HEAD,
                            (time.monotonic() - started) * 1000)
        finally:
            await connection.execute(text("SELECT pg_advisory_unlock(:key)"), {"key": LOCK})
    return None

