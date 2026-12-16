"""the farm's trial beds and their plantings

Revision ID: 0039
Revises: 0035
Create Date: 2026-12-16 18:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0039'
down_revision: str | Sequence[str] | None = '0035'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'trial_beds',
        sa.Column('decoration_id', sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(['decoration_id'], ['owned_decorations.id']),
        sa.PrimaryKeyConstraint('decoration_id'),
    )
    op.create_table(
        'trial_plantings',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('decoration_id', sa.Integer(), nullable=False),
        sa.Column('catalogue_key', sa.String(), nullable=False),
        sa.Column('x', sa.Integer(), nullable=False),
        sa.Column('y', sa.Integer(), nullable=False),
        sa.Column('w', sa.Integer(), nullable=False),
        sa.Column('h', sa.Integer(), nullable=False),
        sa.Column('count', sa.Integer(), nullable=False),
        sa.Column('sown_on', sa.Date(), nullable=True),
        sa.Column('planted_out_on', sa.Date(), nullable=True),
        sa.CheckConstraint('(sown_on IS NULL) <> (planted_out_on IS NULL)', name='ck_trial_plantings_started'),
        sa.ForeignKeyConstraint(['decoration_id'], ['trial_beds.decoration_id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_trial_plantings_bed', 'trial_plantings', ['decoration_id'])


def downgrade() -> None:
    op.drop_index('ix_trial_plantings_bed', table_name='trial_plantings')
    op.drop_table('trial_plantings')
    op.drop_table('trial_beds')
