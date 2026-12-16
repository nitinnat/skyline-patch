"""the farm's records of ended trials and their verdicts

Revision ID: 0046
Revises: 0045
Create Date: 2026-12-16 21:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0046'
down_revision: str | Sequence[str] | None = '0045'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'trial_records',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('catalogue_key', sa.String(), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('count', sa.Integer(), nullable=False),
        sa.Column('sown_on', sa.Date(), nullable=True),
        sa.Column('planted_out_on', sa.Date(), nullable=True),
        sa.Column('ended_on', sa.Date(), nullable=False),
        sa.Column('verdict', sa.String(), nullable=False),
        sa.Column('reasons', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_trial_records_garden', 'trial_records', ['garden_id'])


def downgrade() -> None:
    op.drop_index('ix_trial_records_garden', table_name='trial_records')
    op.drop_table('trial_records')
