"""the day the garden last moved

Revision ID: 0024
Revises: 0023
Create Date: 2026-12-11 23:50:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0024'
down_revision: Union[str, Sequence[str], None] = '0023'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('gardens', sa.Column('moved_on', sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column('gardens', 'moved_on')
