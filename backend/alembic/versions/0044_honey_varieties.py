"""honey varieties from the blooms the bees worked

Revision ID: 0044
Revises: 0043
Create Date: 2026-12-16 20:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0044'
down_revision: str | Sequence[str] | None = '0043'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('hives', sa.Column('blend', postgresql.JSONB(astext_type=sa.Text()), server_default='{}', nullable=False))
    op.create_table(
        'honey_jars',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('variety', sa.String(), nullable=False),
        sa.Column('jars', sa.Integer(), nullable=False),
        sa.Column('collected_on', sa.Date(), nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_honey_jars_garden', 'honey_jars', ['garden_id'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_honey_jars_garden', table_name='honey_jars')
    op.drop_table('honey_jars')
    op.drop_column('hives', 'blend')
