"""gardens remember the day their evening wrap-up was shown

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-05 18:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0007'
down_revision: Union[str, Sequence[str], None] = '0006'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('gardens', sa.Column('wrap_up_on', sa.Date(), nullable=True))


def downgrade() -> None:
    # Only today's value matters: losing it can at most show today's wrap-up once more.
    op.drop_column('gardens', 'wrap_up_on')
