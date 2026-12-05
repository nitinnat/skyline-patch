"""the field guide's sightings, one row for each visitor the gardener has met

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-05 21:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0009'
down_revision: Union[str, Sequence[str], None] = '0008'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'sightings',
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('kind', sa.String(), nullable=False),
        sa.Column('first_seen_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('garden_id', 'kind'),
    )


def downgrade() -> None:
    met = op.get_bind().execute(sa.text("SELECT count(*) FROM sightings")).scalar_one()
    if met:
        raise RuntimeError(
            f"Refusing to downgrade: the field guide holds {met} sightings that would be lost. Nothing was changed."
        )
    op.drop_table('sightings')
