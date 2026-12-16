"""the moth sheet and the night hours it reads

Revision ID: 0060
Revises: 0047
Create Date: 2026-12-16 22:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0060'
down_revision: str | Sequence[str] | None = '0047'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'night_hours',
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('at', sa.DateTime(), nullable=False),
        sa.Column('temp_f', sa.Double(), nullable=False),
        sa.Column('gust_mph', sa.Double(), nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('garden_id', 'at'),
    )
    op.create_table(
        'moth_sheets',
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('since', sa.Date(), nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('garden_id'),
    )


def downgrade() -> None:
    op.drop_table('moth_sheets')
    op.drop_table('night_hours')
