"""farm animals adopted with coins

Revision ID: 0070
Revises: 0058
Create Date: 2026-12-16 23:30:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0070'
down_revision: str | Sequence[str] | None = '0058'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'adopted_animals',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('species', sa.String(), nullable=False),
        sa.Column('adopted_on', sa.Date(), nullable=False),
        sa.Column('request_id', sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('garden_id', 'request_id'),
    )
    op.create_index(op.f('ix_adopted_animals_garden_id'), 'adopted_animals', ['garden_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_adopted_animals_garden_id'), table_name='adopted_animals')
    op.drop_table('adopted_animals')
