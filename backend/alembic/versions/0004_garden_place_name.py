"""gardens keep the name of their place

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-04 21:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0004'
down_revision: Union[str, Sequence[str], None] = '0003'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('gardens', sa.Column('place_name', sa.String(), nullable=True))


def downgrade() -> None:
    named = op.get_bind().execute(sa.text("SELECT count(*) FROM gardens WHERE place_name IS NOT NULL")).scalar_one()
    if named:
        raise RuntimeError(
            f"Refusing to downgrade: {named} gardens have a place name, which would be lost. Nothing was changed."
        )
    op.drop_column('gardens', 'place_name')
