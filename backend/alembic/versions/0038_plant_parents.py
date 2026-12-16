"""the logged cutting, division or saved seed a plant grew from

Revision ID: 0038
Revises: 0033
Create Date: 2026-12-16 12:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0038'
down_revision: str | Sequence[str] | None = '0033'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('plants', sa.Column('parent_log_id', sa.Integer(), nullable=True))
    op.create_foreign_key(
        'plants_parent_log_id_fkey', 'plants', 'care_logs', ['parent_log_id'], ['id'], ondelete='SET NULL'
    )
    op.create_index('ix_plants_parent_log', 'plants', ['parent_log_id'])


def downgrade() -> None:
    linked = op.get_bind().execute(sa.text("SELECT count(*) FROM plants WHERE parent_log_id IS NOT NULL")).scalar_one()
    if linked:
        raise RuntimeError(f"Refusing to downgrade: {linked} plants name the plant they grew from. Nothing was changed.")
    op.drop_index('ix_plants_parent_log', table_name='plants')
    op.drop_constraint('plants_parent_log_id_fkey', 'plants', type_='foreignkey')
    op.drop_column('plants', 'parent_log_id')
