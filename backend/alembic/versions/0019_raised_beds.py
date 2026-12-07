"""vegetable beds and the squares each planting covers

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-06 20:00:00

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
        'raised_beds',
        sa.Column('decoration_id', sa.Integer(), nullable=False),
        sa.Column('pot_id', sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(['decoration_id'], ['owned_decorations.id']),
        sa.ForeignKeyConstraint(['pot_id'], ['pots.id']),
        sa.PrimaryKeyConstraint('decoration_id'),
        sa.UniqueConstraint('pot_id'),
    )
    op.create_table(
        'bed_plantings',
        sa.Column('plant_id', sa.Integer(), nullable=False),
        sa.Column('x', sa.Integer(), nullable=False),
        sa.Column('y', sa.Integer(), nullable=False),
        sa.Column('w', sa.Integer(), nullable=False),
        sa.Column('h', sa.Integer(), nullable=False),
        sa.Column('count', sa.Integer(), nullable=False),
        sa.Column('sown_on', sa.Date(), nullable=True),
        sa.Column('planted_out_on', sa.Date(), nullable=True),
        sa.CheckConstraint('sown_on IS NOT NULL OR planted_out_on IS NOT NULL', name='ck_bed_plantings_started'),
        sa.ForeignKeyConstraint(['plant_id'], ['plants.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('plant_id'),
    )


def downgrade() -> None:
    beds = op.get_bind().execute(sa.text("SELECT count(*) FROM raised_beds")).scalar_one()
    if beds:
        raise RuntimeError(f"Refusing to downgrade: {beds} vegetable beds were bought. Nothing was changed.")
    op.drop_table('bed_plantings')
    op.drop_table('raised_beds')
