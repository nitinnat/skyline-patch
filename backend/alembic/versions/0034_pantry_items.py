"""batches made in the kitchen

Revision ID: 0034
Revises: 0033
Create Date: 2026-12-16 12:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0034'
down_revision: str | Sequence[str] | None = '0033'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'pantry_items',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('larder_use_id', sa.Integer(), nullable=False),
        sa.Column('method', sa.String(), nullable=False),
        sa.Column('plant_key', sa.String(), nullable=False),
        sa.Column('made_on', sa.Date(), nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.ForeignKeyConstraint(['larder_use_id'], ['larder_uses.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_pantry_items_garden', 'pantry_items', ['garden_id'])


def downgrade() -> None:
    op.drop_index('ix_pantry_items_garden', table_name='pantry_items')
    op.drop_table('pantry_items')
