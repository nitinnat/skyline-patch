"""gardens buy plots of land beyond the tree line

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-05 20:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0008'
down_revision: Union[str, Sequence[str], None] = '0007'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'land_plots',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('plot_key', sa.String(), nullable=False),
        sa.Column('bought_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('garden_id', 'plot_key'),
    )


def downgrade() -> None:
    bought = op.get_bind().execute(sa.text("SELECT count(*) FROM land_plots")).scalar_one()
    if bought:
        raise RuntimeError(f"Refusing to downgrade: {bought} plots of land were bought with coins. Nothing was changed.")
    op.drop_table('land_plots')
