"""the workshop's drying rack and the wreaths and hanging bunches made from it

Revision ID: 0050
Revises: 0046
Create Date: 2026-12-16 23:30:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0050'
down_revision: str | Sequence[str] | None = '0046'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'dried_pieces',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('kind', sa.String(), nullable=False),
        sa.Column('season', sa.String(), nullable=False),
        sa.Column('made_on', sa.Date(), nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_dried_pieces_garden', 'dried_pieces', ['garden_id'])
    op.create_index('uq_dried_pieces_wreath_season', 'dried_pieces', ['garden_id', 'season'], unique=True,
                    postgresql_where=sa.text("kind = 'wreath'"))
    op.create_table(
        'dryings',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('bunch_id', sa.Integer(), nullable=False),
        sa.Column('hung_on', sa.Date(), nullable=False),
        sa.Column('ready_on', sa.Date(), nullable=False),
        sa.Column('piece_id', sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(['bunch_id'], ['workshop_bunches.id']),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.ForeignKeyConstraint(['piece_id'], ['dried_pieces.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('bunch_id'),
    )
    op.create_index('ix_dryings_garden', 'dryings', ['garden_id'])


def downgrade() -> None:
    op.drop_index('ix_dryings_garden', table_name='dryings')
    op.drop_table('dryings')
    op.drop_index('uq_dried_pieces_wreath_season', table_name='dried_pieces')
    op.drop_index('ix_dried_pieces_garden', table_name='dried_pieces')
    op.drop_table('dried_pieces')
