"""wildlife seen for real in the real garden, counted beside the farm's first meeting

Revision ID: 0038
Revises: 0037
Create Date: 2026-12-16 12:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0038'
down_revision: str | Sequence[str] | None = '0037'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.alter_column('sightings', 'first_seen_at', existing_type=sa.DateTime(timezone=True), nullable=True)
    op.add_column('sightings', sa.Column('real_count', sa.Integer(), server_default='0', nullable=False))
    op.add_column('sightings', sa.Column('real_last_seen_on', sa.Date(), nullable=True))
    op.add_column('sightings', sa.Column('real_photo_path', sa.String(), nullable=True))


def downgrade() -> None:
    seen = op.get_bind().execute(sa.text("SELECT count(*) FROM sightings WHERE real_count > 0")).scalar_one()
    if seen:
        raise RuntimeError(
            f"Refusing to downgrade: the field guide holds {seen} kinds seen for real that would be lost. Nothing was "
            "changed."
        )
    op.drop_column('sightings', 'real_photo_path')
    op.drop_column('sightings', 'real_last_seen_on')
    op.drop_column('sightings', 'real_count')
    op.alter_column('sightings', 'first_seen_at', existing_type=sa.DateTime(timezone=True), nullable=False)
