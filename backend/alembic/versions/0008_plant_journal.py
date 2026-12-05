"""plants remember when they joined their pot and the day their journal was last opened

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-05 21:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0008'
down_revision: Union[str, Sequence[str], None] = '0007'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('plants', sa.Column('created_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('plants', sa.Column('journal_seen_on', sa.Date(), nullable=True))
    # A plant already planted arrived with its pot, or after the plant before it in the pot was removed.
    op.execute(
        "UPDATE plants SET created_at = GREATEST(pots.created_at, ("
        "SELECT max(earlier.removed_at) FROM plants AS earlier "
        "WHERE earlier.pot_id = plants.pot_id AND earlier.id < plants.id)) "
        "FROM pots WHERE pots.id = plants.pot_id"
    )


def downgrade() -> None:
    op.drop_column('plants', 'journal_seen_on')
    op.drop_column('plants', 'created_at')
