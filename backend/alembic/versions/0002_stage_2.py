"""stage 2: catalogue looks on care profiles, the hero's outfit, area kinds, removal that keeps history

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-04 10:00:00

"""
import logging
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from app.catalogue import match_name
from app.catalogue.service import missing_columns

revision: str = '0002'
down_revision: Union[str, Sequence[str], None] = '0001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

logger = logging.getLogger("alembic.runtime.migration")
TEXT_COLUMNS = ("catalogue_key", "model", "form", "light", "notes")


def upgrade() -> None:
    for column in TEXT_COLUMNS:
        op.add_column('care_profiles', sa.Column(column, sa.String(), nullable=True))
    op.add_column('care_profiles', sa.Column('look', postgresql.JSONB(astext_type=sa.Text()), nullable=True))
    op.add_column('gardens', sa.Column('outfit', sa.Enum('everyday', 'weekend', 'gardening', name='outfit', native_enum=False), server_default='everyday', nullable=False))
    op.add_column('gardens', sa.Column('beard', sa.Boolean(), server_default=sa.true(), nullable=False))
    op.add_column('areas', sa.Column('kind', sa.Enum('balcony', 'bed', name='areakind', native_enum=False), server_default='balcony', nullable=False))
    op.add_column('areas', sa.Column('removed_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('pots', sa.Column('removed_at', sa.DateTime(timezone=True), nullable=True))
    op.drop_constraint('uq_pots_area_cell', 'pots', type_='unique')
    op.create_index('uq_pots_area_cell', 'pots', ['area_id', 'x', 'y'], unique=True, postgresql_where=sa.text('removed_at IS NULL'))
    link_profiles()


def link_profiles() -> None:
    profiles = sa.table(
        'care_profiles',
        sa.column('id'),
        sa.column('species_key'),
        *(sa.column(column) for column in TEXT_COLUMNS),
        sa.column('look', postgresql.JSONB),
    )
    bind = op.get_bind()
    linked = []
    for row in bind.execute(sa.select(profiles)).mappings().all():
        entry = match_name(row['species_key'])
        if entry is not None:
            bind.execute(profiles.update().where(profiles.c.id == row['id']).values(missing_columns(row, entry)))
            linked.append(f"{row['species_key']}={entry.key}")
    logger.info("[0002] linked %s care profiles to the catalogue: %s", len(linked), ", ".join(linked))


def downgrade() -> None:
    op.drop_index('uq_pots_area_cell', table_name='pots', postgresql_where=sa.text('removed_at IS NULL'))
    op.create_unique_constraint('uq_pots_area_cell', 'pots', ['area_id', 'x', 'y'])
    op.drop_column('pots', 'removed_at')
    op.drop_column('areas', 'removed_at')
    op.drop_column('areas', 'kind')
    op.drop_column('gardens', 'beard')
    op.drop_column('gardens', 'outfit')
    op.drop_column('care_profiles', 'look')
    for column in TEXT_COLUMNS:
        op.drop_column('care_profiles', column)
