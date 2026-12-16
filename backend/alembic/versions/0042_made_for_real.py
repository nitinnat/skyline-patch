"""batches made for real

Revision ID: 0042
Revises: 0041
Create Date: 2026-12-16 18:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0042'
down_revision: str | Sequence[str] | None = '0041'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('pantry_items', sa.Column('made_real_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('pantry_items', sa.Column('photo_path', sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column('pantry_items', 'photo_path')
    op.drop_column('pantry_items', 'made_real_at')
