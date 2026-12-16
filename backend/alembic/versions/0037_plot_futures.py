"""what each bought plot is becoming

Revision ID: 0037
Revises: 0031
Create Date: 2026-12-16 12:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0037'
down_revision: str | Sequence[str] | None = '0031'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('land_plots', sa.Column('future', sa.String(), nullable=True))
    op.add_column('land_plots', sa.Column('sown_on', sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column('land_plots', 'sown_on')
    op.drop_column('land_plots', 'future')
