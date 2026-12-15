"""the forecast hour by hour

Revision ID: 0025
Revises: 0024
Create Date: 2026-12-12 18:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0025'
down_revision: Union[str, Sequence[str], None] = '0024'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('weather_hours',
    sa.Column('garden_id', sa.Integer(), nullable=False),
    sa.Column('at', sa.DateTime(), nullable=False),
    sa.Column('temp_f', sa.Double(), nullable=False),
    sa.Column('gust_mph', sa.Double(), nullable=False),
    sa.ForeignKeyConstraint(['garden_id'], ['gardens.id'], ),
    sa.PrimaryKeyConstraint('garden_id', 'at')
    )


def downgrade() -> None:
    op.drop_table('weather_hours')
