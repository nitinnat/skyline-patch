"""gardens remember the season last seen, and keep postcards of the farm

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-05 22:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0010'
down_revision: Union[str, Sequence[str], None] = '0009'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('gardens', sa.Column('season_seen', sa.String(), nullable=True))
    op.create_table(
        'postcards',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('season', sa.Enum('spring', 'summer', 'autumn', 'winter', name='seasonname', native_enum=False),
                  nullable=False),
        sa.Column('year', sa.Integer(), nullable=False),
        sa.Column('kind', sa.Enum('season', 'manual', name='postcardkind', native_enum=False), nullable=False),
        sa.Column('photo_path', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_postcards_garden_created', 'postcards', ['garden_id', 'created_at'])


def downgrade() -> None:
    kept = op.get_bind().execute(sa.text("SELECT count(*) FROM postcards")).scalar_one()
    if kept:
        raise RuntimeError(f"Refusing to downgrade: {kept} postcards would be lost. Nothing was changed.")
    op.drop_index('ix_postcards_garden_created', table_name='postcards')
    op.drop_table('postcards')
    # Losing the season last seen can at most play this season's moment once more.
    op.drop_column('gardens', 'season_seen')
