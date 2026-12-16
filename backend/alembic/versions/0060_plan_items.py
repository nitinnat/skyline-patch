"""a coming season's plan for the vegetable beds

Revision ID: 0060
Revises: 0046
Create Date: 2026-12-16 21:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0060'
down_revision: str | Sequence[str] | None = '0046'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'plan_items',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('season', sa.String(), nullable=False),
        sa.Column('decoration_id', sa.Integer(), nullable=False),
        sa.Column('catalogue_key', sa.String(), nullable=False),
        sa.Column('x', sa.Integer(), nullable=False),
        sa.Column('y', sa.Integer(), nullable=False),
        sa.Column('w', sa.Integer(), nullable=False),
        sa.Column('h', sa.Integer(), nullable=False),
        sa.Column('count', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['decoration_id'], ['owned_decorations.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_plan_items_garden_season', 'plan_items', ['garden_id', 'season'])


def downgrade() -> None:
    op.drop_index('ix_plan_items_garden_season', table_name='plan_items')
    op.drop_table('plan_items')
