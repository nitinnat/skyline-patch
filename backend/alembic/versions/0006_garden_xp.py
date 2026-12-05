"""gardens earn experience, counted from their done quests

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-05 12:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0006'
down_revision: Union[str, Sequence[str], None] = '0005'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('gardens', sa.Column('xp', sa.Integer(), server_default='0', nullable=False))
    op.execute(
        "UPDATE gardens SET xp = (SELECT COALESCE(SUM(reward_coins), 0) FROM quests "
        "WHERE quests.garden_id = gardens.id AND quests.status = 'done')"
    )


def downgrade() -> None:
    # Experience is the sum of every done quest's reward, so upgrading again counts it back exactly.
    op.drop_column('gardens', 'xp')
