"""the workshop's gathered bunches and pressings

Revision ID: 0048
Revises: 0047
Create Date: 2026-12-16 22:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0048'
down_revision: str | Sequence[str] | None = '0047'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'workshop_bunches',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('source_kind', sa.String(), nullable=False),
        sa.Column('source_id', sa.Integer(), nullable=False),
        sa.Column('plant_id', sa.Integer(), nullable=True),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('gathered_on', sa.Date(), nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.ForeignKeyConstraint(['plant_id'], ['plants.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('garden_id', 'source_kind', 'source_id', 'gathered_on'),
    )
    op.create_table(
        'pressings',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('bunch_id', sa.Integer(), nullable=False),
        sa.Column('started_on', sa.Date(), nullable=False),
        sa.Column('ready_on', sa.Date(), nullable=False),
        sa.ForeignKeyConstraint(['bunch_id'], ['workshop_bunches.id']),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('bunch_id'),
    )
    op.create_index('ix_pressings_garden', 'pressings', ['garden_id'])


def downgrade() -> None:
    op.drop_index('ix_pressings_garden', table_name='pressings')
    op.drop_table('pressings')
    op.drop_table('workshop_bunches')
