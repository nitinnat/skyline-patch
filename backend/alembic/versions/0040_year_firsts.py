"""the firsts of the year the farm has marked

Revision ID: 0040
Revises: 0039
Create Date: 2026-12-16 13:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0040'
down_revision: str | Sequence[str] | None = '0039'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'year_firsts',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('kind', sa.Enum('frost', 'snow', 'flower', 'harvest', name='firstkind', native_enum=False), nullable=False),
        sa.Column('year', sa.Integer(), nullable=False),
        sa.Column('marked_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('garden_id', 'kind', 'year'),
    )


def downgrade() -> None:
    op.drop_table('year_firsts')
