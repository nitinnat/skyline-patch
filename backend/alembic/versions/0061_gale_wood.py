"""sticks a gale brought down, gathered into the shed

Revision ID: 0061
Revises: 0047
Create Date: 2026-12-16 22:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0061'
down_revision: str | Sequence[str] | None = '0047'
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
