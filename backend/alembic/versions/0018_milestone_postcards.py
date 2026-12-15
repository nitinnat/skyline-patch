"""a postcard of a milestone keeps its caption

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-06 18:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0018'
down_revision: str | Sequence[str] | None = '0017'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('postcards', sa.Column('caption', sa.String(), nullable=True))


def downgrade() -> None:
    kept = op.get_bind().execute(sa.text("SELECT count(*) FROM postcards WHERE caption IS NOT NULL")).scalar_one()
    if kept:
        raise RuntimeError(f"Refusing to downgrade: {kept} postcard captions would be lost. Nothing was changed.")
    op.drop_column('postcards', 'caption')
