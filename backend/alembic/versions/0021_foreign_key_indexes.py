"""indexes on the foreign keys the farm and the journal read by

Revision ID: 0021
Revises: 0020
Create Date: 2026-12-11 22:00:00

"""
from typing import Sequence, Union

from alembic import op

revision: str = '0021'
down_revision: Union[str, Sequence[str], None] = '0020'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index('ix_care_logs_plant_created', 'care_logs', ['plant_id', 'created_at'])
    op.create_index('ix_plants_pot', 'plants', ['pot_id'])
    op.create_index('ix_quests_pot', 'quests', ['pot_id'])
    op.create_index('ix_quests_plant', 'quests', ['plant_id'])


def downgrade() -> None:
    op.drop_index('ix_quests_plant', table_name='quests')
    op.drop_index('ix_quests_pot', table_name='quests')
    op.drop_index('ix_plants_pot', table_name='plants')
    op.drop_index('ix_care_logs_plant_created', table_name='care_logs')
