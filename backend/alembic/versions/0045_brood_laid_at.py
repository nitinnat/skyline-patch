"""broods: the moment each was laid, so a dormancy earlier that day does not end it

Revision ID: 0045
Revises: 0044
Create Date: 2026-12-16 20:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0045'
down_revision: str | Sequence[str] | None = '0044'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('broods', sa.Column('laid_at', sa.DateTime(timezone=True), nullable=True))
    op.execute(
        "UPDATE broods SET laid_at = broods.laid_on::timestamp AT TIME ZONE gardens.timezone "
        "FROM gardens WHERE gardens.id = broods.garden_id"
    )
    op.alter_column('broods', 'laid_at', nullable=False)


def downgrade() -> None:
    op.drop_column('broods', 'laid_at')
