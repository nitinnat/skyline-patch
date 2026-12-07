"""seeds sown in greenhouse trays keep their cells, sowing day and sprouting day

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-06 21:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0019'
down_revision: Union[str, Sequence[str], None] = '0018'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'sowings',
        sa.Column('plant_id', sa.Integer(), nullable=False),
        sa.Column('first_cell', sa.Integer(), nullable=False),
        sa.Column('cells', sa.Integer(), nullable=False),
        sa.Column('sown_on', sa.Date(), nullable=False),
        sa.Column('sprouted_on', sa.Date(), nullable=True),
        sa.ForeignKeyConstraint(['plant_id'], ['plants.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('plant_id'),
    )


def downgrade() -> None:
    sown = op.get_bind().execute(sa.text("SELECT count(*) FROM sowings")).scalar_one()
    if sown:
        raise RuntimeError(f"Refusing to downgrade: {sown} sowings would lose their trays. Nothing was changed.")
    op.drop_table('sowings')
