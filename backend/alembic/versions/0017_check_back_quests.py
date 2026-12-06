"""a Look in quest can check back on something the gardener noticed

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-06 12:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0017'
down_revision: Union[str, Sequence[str], None] = '0016'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('quests', sa.Column('check_back', sa.Boolean(), server_default=sa.false(), nullable=False))


def downgrade() -> None:
    asked = op.get_bind().execute(sa.text("SELECT count(*) FROM quests WHERE check_back")).scalar_one()
    if asked:
        raise RuntimeError(f"Refusing to downgrade: {asked} quests checked back on a plant. Nothing was changed.")
    op.drop_column('quests', 'check_back')
