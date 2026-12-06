"""gardens landscape their tiles: ground, paths, hedges, edging and scenery plants

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-06 09:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0013'
down_revision: Union[str, Sequence[str], None] = '0012'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'landscape_tiles',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('x', sa.Integer(), nullable=False),
        sa.Column('y', sa.Integer(), nullable=False),
        sa.Column('layer', sa.String(), nullable=False),
        sa.Column('kind', sa.String(), nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('garden_id', 'x', 'y', 'layer'),
    )


def downgrade() -> None:
    laid = op.get_bind().execute(sa.text("SELECT count(*) FROM landscape_tiles")).scalar_one()
    if laid:
        raise RuntimeError(f"Refusing to downgrade: {laid} landscaped tiles were bought with coins. Nothing was changed.")
    op.drop_table('landscape_tiles')
