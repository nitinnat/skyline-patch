"""what was taken from the kitchen larder

Revision ID: 0033
Revises: 0031
Create Date: 2026-12-16 09:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0033'
down_revision: str | Sequence[str] | None = '0031'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'larder_uses',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('plant_key', sa.String(), nullable=False),
        sa.Column('amount', sa.Integer(), nullable=False),
        sa.Column('used_on', sa.Date(), nullable=False),
        sa.Column('reason', sa.String(), nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_larder_uses_garden', 'larder_uses', ['garden_id'])


def downgrade() -> None:
    op.drop_index('ix_larder_uses_garden', table_name='larder_uses')
    op.drop_table('larder_uses')
