"""gardens keep how many cottage upgrades are built

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-05 23:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0012'
down_revision: Union[str, Sequence[str], None] = '0011'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('gardens', sa.Column('home_level', sa.Integer(), server_default='0', nullable=False))


def downgrade() -> None:
    built = op.get_bind().execute(sa.text("SELECT count(*) FROM gardens WHERE home_level > 0")).scalar_one()
    if built:
        raise RuntimeError("Refusing to downgrade: the cottage has upgrades that would be lost. Nothing was changed.")
    op.drop_column('gardens', 'home_level')
