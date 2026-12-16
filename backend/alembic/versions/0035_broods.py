"""broods: eggs, caterpillars and chrysalises on the farm's host plants

Revision ID: 0035
Revises: 0034
Create Date: 2026-12-16 09:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0035'
down_revision: str | Sequence[str] | None = '0034'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'broods',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('kind', sa.String(), nullable=False),
        sa.Column('plant_id', sa.Integer(), nullable=True),
        sa.Column('laid_on', sa.Date(), nullable=False),
        sa.Column('emerged_on', sa.Date(), nullable=True),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['plant_id'], ['plants.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_broods_garden', 'broods', ['garden_id'])
    op.create_index(
        'uq_broods_growing', 'broods', ['plant_id', 'kind'], unique=True, postgresql_where=sa.text('emerged_on IS NULL')
    )


def downgrade() -> None:
    op.drop_index('uq_broods_growing', table_name='broods')
    op.drop_index('ix_broods_garden', table_name='broods')
    op.drop_table('broods')
