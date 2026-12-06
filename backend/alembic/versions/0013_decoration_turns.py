"""decorations keep how many quarter turns they stand at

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
    op.add_column('owned_decorations', sa.Column('turns', sa.Integer(), server_default='0', nullable=False))


def downgrade() -> None:
    turned = op.get_bind().execute(sa.text("SELECT count(*) FROM owned_decorations WHERE turns > 0")).scalar_one()
    if turned:
        raise RuntimeError(f"Refusing to downgrade: {turned} decorations are turned and would lose it. Nothing was changed.")
    op.drop_column('owned_decorations', 'turns')
