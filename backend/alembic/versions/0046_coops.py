"""the farm's henhouse and its eggs

Revision ID: 0046
Revises: 0045
Create Date: 2026-12-16 20:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0046'
down_revision: str | Sequence[str] | None = '0045'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'coops',
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('eggs', sa.Float(), server_default='0', nullable=False),
        sa.Column('since', sa.Date(), nullable=False),
        sa.Column('collected', sa.Integer(), server_default='0', nullable=False),
        sa.Column('first_collected', sa.Date(), nullable=True),
        sa.Column('last_collected', sa.Date(), nullable=True),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('garden_id'),
    )


def downgrade() -> None:
    op.drop_table('coops')
