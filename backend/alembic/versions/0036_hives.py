"""the farm's beehive

Revision ID: 0036
Revises: 0035
Create Date: 2026-12-16 12:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0036'
down_revision: str | Sequence[str] | None = '0035'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'hives',
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('honey', sa.Float(), server_default='0', nullable=False),
        sa.Column('since', sa.Date(), nullable=False),
        sa.Column('jars', sa.Integer(), server_default='0', nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('garden_id'),
    )


def downgrade() -> None:
    op.drop_table('hives')
