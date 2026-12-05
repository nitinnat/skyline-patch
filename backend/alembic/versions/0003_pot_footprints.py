"""pots cover a rectangle of cells: w and h

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-04 18:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0003'
down_revision: Union[str, Sequence[str], None] = '0002'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('pots', sa.Column('w', sa.Integer(), server_default='1', nullable=False))
    op.add_column('pots', sa.Column('h', sa.Integer(), server_default='1', nullable=False))


def downgrade() -> None:
    bigger = op.get_bind().execute(sa.text("SELECT count(*) FROM pots WHERE w > 1 OR h > 1")).scalar_one()
    if bigger:
        raise RuntimeError(
            f"Refusing to downgrade: {bigger} pots cover more than one cell, and their footprints would be lost. "
            "Nothing was changed."
        )
    op.drop_column('pots', 'h')
    op.drop_column('pots', 'w')
