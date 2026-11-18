"""initial

Revision ID: 0001
Revises: 
Create Date: 2026-11-18 22:58:03.914839

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = '0001'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('care_profiles',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('species_key', sa.String(), nullable=False),
    sa.Column('display_name', sa.String(), nullable=False),
    sa.Column('category', sa.Enum('leafy_herb', 'fruiting', 'flowering', 'succulent', 'shrub', 'generic', name='category', native_enum=False), nullable=False),
    sa.Column('water_interval_days', sa.Double(), nullable=False),
    sa.Column('min_temp_f', sa.Integer(), nullable=False),
    sa.Column('max_temp_f', sa.Integer(), nullable=False),
    sa.Column('max_wind_mph', sa.Integer(), nullable=False),
    sa.Column('details', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('needs_review', sa.Boolean(), nullable=False),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('species_key', name='uq_care_profiles_species_key')
    )
    op.create_table('gardens',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(), nullable=False),
    sa.Column('latitude', sa.Double(), nullable=False),
    sa.Column('longitude', sa.Double(), nullable=False),
    sa.Column('timezone', sa.String(), nullable=False),
    sa.Column('coins', sa.Integer(), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_table('areas',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('garden_id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(), nullable=False),
    sa.Column('width_ft', sa.Integer(), nullable=False),
    sa.Column('depth_ft', sa.Integer(), nullable=False),
    sa.Column('sun', sa.Enum('N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', name='sun', native_enum=False), nullable=False),
    sa.Column('rain_reaches', sa.Boolean(), nullable=False),
    sa.Column('sort_order', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['garden_id'], ['gardens.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_table('owned_decorations',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('garden_id', sa.Integer(), nullable=False),
    sa.Column('item_key', sa.String(), nullable=False),
    sa.Column('x', sa.Integer(), nullable=True),
    sa.Column('y', sa.Integer(), nullable=True),
    sa.ForeignKeyConstraint(['garden_id'], ['gardens.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_table('weather_days',
    sa.Column('garden_id', sa.Integer(), nullable=False),
    sa.Column('day', sa.Date(), nullable=False),
    sa.Column('temp_min_f', sa.Double(), nullable=False),
    sa.Column('temp_max_f', sa.Double(), nullable=False),
    sa.Column('precip_in', sa.Double(), nullable=False),
    sa.Column('wind_gust_mph', sa.Double(), nullable=False),
    sa.Column('fetched_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['garden_id'], ['gardens.id'], ),
    sa.PrimaryKeyConstraint('garden_id', 'day')
    )
    op.create_table('pots',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('area_id', sa.Integer(), nullable=False),
    sa.Column('x', sa.Integer(), nullable=False),
    sa.Column('y', sa.Integer(), nullable=False),
    sa.Column('size', sa.Enum('S', 'M', 'L', name='potsize', native_enum=False), nullable=False),
    sa.Column('sheltered', sa.Boolean(), nullable=False),
    sa.Column('interval_factor', sa.Double(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['area_id'], ['areas.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('area_id', 'x', 'y', name='uq_pots_area_cell')
    )
    op.create_table('plants',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('pot_id', sa.Integer(), nullable=False),
    sa.Column('care_profile_id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(), nullable=False),
    sa.Column('variety', sa.String(), nullable=True),
    sa.Column('stage', sa.Enum('seedling', 'growing', 'blooming', 'dormant', name='stage', native_enum=False), nullable=False),
    sa.Column('last_looked_on', sa.Date(), nullable=True),
    sa.Column('removed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('removed_reason', sa.String(), nullable=True),
    sa.ForeignKeyConstraint(['care_profile_id'], ['care_profiles.id'], ),
    sa.ForeignKeyConstraint(['pot_id'], ['pots.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_table('quests',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('garden_id', sa.Integer(), nullable=False),
    sa.Column('day', sa.Date(), nullable=False),
    sa.Column('kind', sa.Enum('water', 'protect', 'bring_out', 'look_in', name='questkind', native_enum=False), nullable=False),
    sa.Column('pot_id', sa.Integer(), nullable=False),
    sa.Column('plant_id', sa.Integer(), nullable=False),
    sa.Column('reason', sa.String(), nullable=False),
    sa.Column('reward_coins', sa.Integer(), nullable=False),
    sa.Column('status', sa.Enum('open', 'done', 'expired', name='queststatus', native_enum=False), nullable=False),
    sa.Column('answer', sa.String(), nullable=True),
    sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
    sa.ForeignKeyConstraint(['garden_id'], ['gardens.id'], ),
    sa.ForeignKeyConstraint(['plant_id'], ['plants.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['pot_id'], ['pots.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index('uq_quests_kind_pot_day', 'quests', ['garden_id', 'day', 'kind', 'pot_id'], unique=True, postgresql_where=sa.text("kind != 'look_in'"))
    op.create_index('uq_quests_look_in_day', 'quests', ['garden_id', 'day'], unique=True, postgresql_where=sa.text("kind = 'look_in'"))
    op.create_table('care_logs',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('garden_id', sa.Integer(), nullable=False),
    sa.Column('pot_id', sa.Integer(), nullable=True),
    sa.Column('plant_id', sa.Integer(), nullable=True),
    sa.Column('quest_id', sa.Integer(), nullable=True),
    sa.Column('action', sa.Enum('watered', 'soil_wet', 'sheltered', 'unsheltered', 'looked_ok', 'looked_off', 'stage_changed', name='logaction', native_enum=False), nullable=False),
    sa.Column('note', sa.String(), nullable=True),
    sa.Column('photo_path', sa.String(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['garden_id'], ['gardens.id'], ),
    sa.ForeignKeyConstraint(['plant_id'], ['plants.id'], ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['pot_id'], ['pots.id'], ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['quest_id'], ['quests.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id')
    )


def downgrade() -> None:
    op.drop_table('care_logs')
    op.drop_index('uq_quests_look_in_day', table_name='quests', postgresql_where=sa.text("kind = 'look_in'"))
    op.drop_index('uq_quests_kind_pot_day', table_name='quests', postgresql_where=sa.text("kind != 'look_in'"))
    op.drop_table('quests')
    op.drop_table('plants')
    op.drop_table('pots')
    op.drop_table('weather_days')
    op.drop_table('owned_decorations')
    op.drop_table('areas')
    op.drop_table('gardens')
    op.drop_table('care_profiles')
