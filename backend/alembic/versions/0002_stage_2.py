"""stage 2: catalogue looks on care profiles, the hero's outfit, area kinds, removal that keeps history

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-04 10:00:00

"""
import json
import logging
from pathlib import Path
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0002'
down_revision: Union[str, Sequence[str], None] = '0001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

logger = logging.getLogger("alembic.runtime.migration")
TEXT_COLUMNS = ("catalogue_key", "model", "form", "light", "notes")
PLANTS = Path(__file__).resolve().parents[2] / "app" / "catalogue" / "plants"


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


def fold(name: str) -> str:
    return " ".join(name.lower().split())


def link_profiles() -> None:
    """Self-contained on purpose: it reads the plant files as they are when it runs, not through the app's code."""
    keys = {}
    for path in sorted(PLANTS.glob("*.json")):
        for entry in json.loads(path.read_text()):
            for name in (entry["name"], *entry.get("aliases", [])):
                keys.setdefault(fold(name), entry["key"])
    profiles = sa.table('care_profiles', sa.column('id'), sa.column('species_key'), sa.column('catalogue_key'))
    bind = op.get_bind()
    linked = 0
    for profile_id, species_key in bind.execute(sa.select(profiles.c.id, profiles.c.species_key)).all():
        key = keys.get(fold(species_key))
        if key is not None:
            bind.execute(profiles.update().where(profiles.c.id == profile_id).values(catalogue_key=key))
            linked += 1
    logger.info("[0002] linked %s care profiles to the catalogue", linked)


def downgrade() -> None:
    """The catalogue links alone may go: upgrading again makes them from the names."""
    pots, areas, beds, heroes, estimates = op.get_bind().execute(sa.text(
        "SELECT (SELECT count(*) FROM pots WHERE removed_at IS NOT NULL), "
        "(SELECT count(*) FROM areas WHERE removed_at IS NOT NULL), "
        "(SELECT count(*) FROM areas WHERE kind = 'bed'), "
        "(SELECT count(*) FROM gardens WHERE outfit != 'everyday' OR NOT beard), "
        "(SELECT count(*) FROM care_profiles WHERE COALESCE(look::text, model, form, light, notes) IS NOT NULL)"
    )).one()
    if pots or areas:
        raise RuntimeError(
            f"Refusing to downgrade: {pots} removed pots and {areas} removed areas would come back as live ones, "
            "or break the one pot to a cell rule. Nothing was changed."
        )
    if beds or heroes or estimates:
        raise RuntimeError(
            f"Refusing to downgrade: {beds} beds, {heroes} gardens with a chosen look and {estimates} care profiles "
            "with a stored look would lose them. Nothing was changed."
        )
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
