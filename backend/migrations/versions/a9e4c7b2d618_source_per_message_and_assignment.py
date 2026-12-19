"""one source row per (message, assignment), so a message that holds several assignments links to each

Revision ID: a9e4c7b2d618
Revises: d7a2c9e4b813
Create Date: 2026-12-19
"""
from alembic import op

revision = "a9e4c7b2d618"
down_revision = "d7a2c9e4b813"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("assignment_sources") as batch:
        batch.drop_constraint("uq_source_message_chat", type_="unique")
        batch.create_unique_constraint("uq_source_message_chat_assignment", ["message_id", "chat_jid", "assignment_id"])


def downgrade() -> None:
    # Keep the oldest row of each message before the stricter rule comes back.
    op.execute(
        "DELETE FROM assignment_sources WHERE id NOT IN ("
        "SELECT id FROM (SELECT MIN(id) AS id FROM assignment_sources GROUP BY message_id, chat_jid) AS keep)"
    )
    with op.batch_alter_table("assignment_sources") as batch:
        batch.drop_constraint("uq_source_message_chat_assignment", type_="unique")
        batch.create_unique_constraint("uq_source_message_chat", ["message_id", "chat_jid"])
