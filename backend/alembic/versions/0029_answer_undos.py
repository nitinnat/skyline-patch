"""what each care answer replaced, so it can be undone, and whether a quest has paid

Revision ID: 0029
Revises: 0028
Create Date: 2026-12-15 12:00:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0029'
down_revision: str | Sequence[str] | None = '0028'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('quests', sa.Column('paid', sa.Boolean(), server_default=sa.false(), nullable=False))
    op.execute("UPDATE quests SET paid = true WHERE status = 'done'")
    op.create_table(
        'answer_undos',
        sa.Column('log_id', sa.Integer(), autoincrement=False, nullable=False),
        sa.Column('garden_id', sa.Integer(), nullable=False),
        sa.Column('answered_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('interval_factor', sa.Float(), nullable=True),
        sa.Column('sheltered', sa.Boolean(), nullable=True),
        sa.Column('last_looked_on', sa.Date(), nullable=True),
        sa.Column('undone_at', sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(['garden_id'], ['gardens.id']),
        sa.PrimaryKeyConstraint('log_id'),
    )


def downgrade() -> None:
    # A paid quest that is not done was reopened by an undo, and may since have been withdrawn by a sync, which can
    # open it again the same day.
    reopened = op.get_bind().execute(sa.text("SELECT count(*) FROM quests WHERE paid AND status <> 'done'")).scalar_one()
    if reopened:
        raise RuntimeError(
            f"Refusing to downgrade: {reopened} quests were reopened by an undo and have paid, and would pay again. "
            "Nothing was changed."
        )
    op.drop_table('answer_undos')
    op.drop_column('quests', 'paid')
