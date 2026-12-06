"""indoor areas name the cottage room they are

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-05 23:30:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0013'
down_revision: Union[str, Sequence[str], None] = '0012'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('areas', sa.Column('room', sa.Enum('living', 'kitchen', name='room', native_enum=False), nullable=True))


def downgrade() -> None:
    rooms = op.get_bind().execute(sa.text("SELECT count(*) FROM areas WHERE room IS NOT NULL OR kind = 'indoor'")).scalar_one()
    if rooms:
        raise RuntimeError(f"Refusing to downgrade: {rooms} indoor areas would lose their room. Nothing was changed.")
    op.drop_column('areas', 'room')
