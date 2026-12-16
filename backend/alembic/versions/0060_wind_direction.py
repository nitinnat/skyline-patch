"""each weather day's dominant wind direction

Revision ID: 0060
Revises: 0046
Create Date: 2026-12-16 22:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0060'
down_revision: str | Sequence[str] | None = '0046'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('weather_days', sa.Column('wind_dir_deg', sa.Float(), nullable=True))


def downgrade() -> None:
    op.drop_column('weather_days', 'wind_dir_deg')
