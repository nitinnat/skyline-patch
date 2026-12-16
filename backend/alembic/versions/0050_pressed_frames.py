"""pressed-flower frames

Revision ID: 0050
Revises: 0046
Create Date: 2026-12-16 23:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0050'
down_revision: str | Sequence[str] | None = '0046'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'workshop_frames',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('furniture_id', sa.Integer(), nullable=False),
        sa.Column('made_on', sa.Date(), nullable=False),
        sa.ForeignKeyConstraint(['furniture_id'], ['owned_furniture.id']),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('furniture_id'),
    )
    op.create_index(op.f('ix_workshop_frames_garden_id'), 'workshop_frames', ['garden_id'])
    op.add_column('pressings', sa.Column('frame_id', sa.Integer(), nullable=True))
    op.create_foreign_key('pressings_frame_id_fkey', 'pressings', 'workshop_frames', ['frame_id'], ['id'])


def downgrade() -> None:
    op.drop_constraint('pressings_frame_id_fkey', 'pressings', type_='foreignkey')
    op.drop_column('pressings', 'frame_id')
    op.drop_index(op.f('ix_workshop_frames_garden_id'), table_name='workshop_frames')
    op.drop_table('workshop_frames')
