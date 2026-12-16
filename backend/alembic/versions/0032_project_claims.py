"""garden projects, claimed through a quest of no pot

Revision ID: 0032
Revises: 0031
Create Date: 2026-12-16 12:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0032'
down_revision: str | Sequence[str] | None = '0031'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'project_claims',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('key', sa.String(), nullable=False),
        sa.Column('year', sa.Integer(), nullable=True),
        sa.Column('claimed_on', sa.Date(), nullable=False),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id'], ),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('garden_id', 'key', 'year', postgresql_nulls_not_distinct=True),
    )
    op.alter_column('quests', 'pot_id', existing_type=sa.Integer(), nullable=True)
    op.alter_column('quests', 'plant_id', existing_type=sa.Integer(), nullable=True)


def downgrade() -> None:
    claimed = op.get_bind().execute(sa.text("SELECT count(*) FROM quests WHERE pot_id IS NULL")).scalar_one()
    if claimed:
        raise RuntimeError(f"Refusing to downgrade: {claimed} project quests have no pot. Nothing was changed.")
    op.alter_column('quests', 'plant_id', existing_type=sa.Integer(), nullable=False)
    op.alter_column('quests', 'pot_id', existing_type=sa.Integer(), nullable=False)
    op.drop_table('project_claims')
