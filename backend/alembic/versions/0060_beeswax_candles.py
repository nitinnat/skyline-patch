"""beeswax candles poured at the workshop bench

Revision ID: 0060
Revises: 0048
Create Date: 2026-12-16 23:30:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0060'
down_revision: str | Sequence[str] | None = '0048'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'workshop_candles',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('poured_on', sa.Date(), nullable=False),
        sa.Column('ready_on', sa.Date(), nullable=False),
        sa.Column('decoration_id', sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(['decoration_id'], ['owned_decorations.id']),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('decoration_id'),
    )
    op.create_index(op.f('ix_workshop_candles_garden_id'), 'workshop_candles', ['garden_id'])


def downgrade() -> None:
    op.drop_index(op.f('ix_workshop_candles_garden_id'), table_name='workshop_candles')
    op.drop_table('workshop_candles')
