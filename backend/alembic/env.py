import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy import Connection
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from app import models  # noqa: F401
from app.animals import models as animal_models  # noqa: F401
from app.beds import models as bed_models  # noqa: F401
from app.farm import broods, counts, sketches  # noqa: F401
from app.interior import models as interior_models  # noqa: F401
from app.greenhouse import models as greenhouse_models  # noqa: F401
from app.hive import models as hive_models  # noqa: F401
from app.hens import models as hens_models  # noqa: F401
from app.kitchen import models as kitchen_models  # noqa: F401
from app.moths import models as moth_models  # noqa: F401
from app.push import models as push_models  # noqa: F401
from app.plans import models as plan_models  # noqa: F401
from app.projects import models as project_models  # noqa: F401
from app.trials import models as trial_models  # noqa: F401
from app.wood import models as wood_models  # noqa: F401
from app.workshop import models as workshop_models  # noqa: F401
from app.workshop import rack_models  # noqa: F401
from app.config import settings
from app.db import Base

if context.config.attributes.get("configure_logger", True):
    fileConfig(context.config.config_file_name)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=settings.database_url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)
    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online() -> None:
    engine = create_async_engine(settings.database_url, poolclass=NullPool)
    async with engine.connect() as connection:
        await connection.run_sync(run_migrations)
    await engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())
