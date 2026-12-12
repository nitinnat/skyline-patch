"""the request that bought each decoration and piece of furniture, so a buy sent twice pays once

Revision ID: 0022
Revises: 0021
Create Date: 2026-12-11 12:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0022'
down_revision: Union[str, Sequence[str], None] = '0021'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES = ('owned_decorations', 'owned_furniture')


def upgrade() -> None:
    for table in TABLES:
        op.add_column(table, sa.Column('request_id', sa.Uuid(), nullable=True))
        op.create_unique_constraint(f'{table}_garden_id_request_id_key', table, ['garden_id', 'request_id'])


def downgrade() -> None:
    for table in TABLES:
        op.drop_constraint(f'{table}_garden_id_request_id_key', table, type_='unique')
        op.drop_column(table, 'request_id')
