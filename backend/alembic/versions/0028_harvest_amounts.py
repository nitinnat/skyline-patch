"""how many were picked in a harvest

Revision ID: 0028
Revises: 0027
Create Date: 2026-12-15 12:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0028'
down_revision: Union[str, Sequence[str], None] = '0027'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('care_logs', sa.Column('amount', sa.Integer(), nullable=True))


def downgrade() -> None:
    counted = op.get_bind().execute(sa.text("SELECT count(*) FROM care_logs WHERE amount IS NOT NULL")).scalar_one()
    if counted:
        raise RuntimeError(f"Refusing to downgrade: {counted} harvests say how many were picked. Nothing was changed.")
    op.drop_column('care_logs', 'amount')
