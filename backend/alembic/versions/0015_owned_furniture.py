"""indoor furniture the gardener owns, stored or placed inside a building

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-06 09:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0015'
down_revision: Union[str, Sequence[str], None] = '0014'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'owned_furniture',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('item_key', sa.String(), nullable=False),
        sa.Column('interior', sa.String(), nullable=True),
        sa.Column('x', sa.Integer(), nullable=True),
        sa.Column('y', sa.Integer(), nullable=True),
        sa.Column('turns', sa.Integer(), server_default='0', nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('id'),
    )


def downgrade() -> None:
    owned = op.get_bind().execute(sa.text("SELECT count(*) FROM owned_furniture")).scalar_one()
    if owned:
        raise RuntimeError(f"Refusing to downgrade: {owned} pieces of furniture were bought. Nothing was changed.")
    op.drop_table('owned_furniture')
