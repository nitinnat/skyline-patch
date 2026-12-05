"""paired devices, one garden at most, and care log indexes

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-05 09:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0005'
down_revision: Union[str, Sequence[str], None] = '0004'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'paired_devices',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('token_hash', sa.String(), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('last_seen', sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('token_hash'),
    )
    op.create_index('uq_gardens_one', 'gardens', [sa.text('(true)')], unique=True)
    op.create_index('ix_care_logs_pot_created', 'care_logs', ['pot_id', 'created_at'])
    op.create_index('ix_care_logs_garden_action', 'care_logs', ['garden_id', 'action'])


def downgrade() -> None:
    paired = op.get_bind().execute(sa.text("SELECT count(*) FROM paired_devices")).scalar_one()
    if paired:
        raise RuntimeError(
            f"Refusing to downgrade: {paired} paired devices would have to pair again. Remove them in Setup first. "
            "Nothing was changed."
        )
    op.drop_index('ix_care_logs_garden_action', table_name='care_logs')
    op.drop_index('ix_care_logs_pot_created', table_name='care_logs')
    op.drop_index('uq_gardens_one', table_name='gardens')
    op.drop_table('paired_devices')
