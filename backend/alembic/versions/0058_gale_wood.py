"""sticks a gale brought down, gathered into the shed

Revision ID: 0058
Revises: 0057
Create Date: 2026-12-16 22:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0058'
down_revision: str | Sequence[str] | None = '0057'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'gale_wood',
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('fell_on', sa.Date(), nullable=False),
        sa.Column('gathered_on', sa.Date(), nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('garden_id', 'fell_on'),
    )


def downgrade() -> None:
    op.drop_table('gale_wood')
