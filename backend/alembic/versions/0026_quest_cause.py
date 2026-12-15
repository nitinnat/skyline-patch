"""a Protect quest's cause and forecast

Revision ID: 0026
Revises: 0025
Create Date: 2026-12-12 12:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0026'
down_revision: Union[str, Sequence[str], None] = '0025'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('quests', sa.Column('cause', sa.Enum('cold', 'heat', 'wind', name='limit', native_enum=False), nullable=True))
    op.add_column('quests', sa.Column('forecast', sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column('quests', 'forecast')
    op.drop_column('quests', 'cause')
