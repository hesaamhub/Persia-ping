"""Panel sync outbox, slot generations, admin session version and OTP hash-only storage

Adds:
  * panel_accounts.generation + 'pending' status, so a stale in-flight panel
    operation can be superseded instead of merely having its retry flag cleared;
  * panel_sync_jobs, the durable outbox that turns "the panel call failed but we
    already committed and returned 200" into a retryable, observable job;
  * admin_users.session_version, so a credential/2FA reset invalidates old tokens;
  * email_codes.email_hash, with the plaintext address dropped.

Keep revision ids at <= 32 characters: Alembic hardcodes alembic_version.version_num
as String(32), so a longer id fails on PostgreSQL (it silently passes on SQLite).

Revision ID: 0008_panel_sync_outbox_and_pii
Revises: 0007_order_reconcile_terminal
Create Date: 2026-12-27 00:00:00.000000
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0008_panel_outbox_pii"
down_revision: Union[str, None] = "0007_order_reconcile_terminal"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("panel_accounts") as batch_op:
        batch_op.add_column(
            sa.Column("generation", sa.Integer(), nullable=False, server_default="1")
        )
        # SQLite cannot ALTER a CHECK constraint in place; batch_alter_table recreates the
        # table, which also works on PostgreSQL.
        batch_op.drop_constraint("ck_panel_accounts_status", type_="check")
        batch_op.create_check_constraint(
            "ck_panel_accounts_status",
            "status IN ('active', 'pending', 'disabled', 'deleted')",
        )

    op.create_table(
        "panel_sync_jobs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column(
            "subscription_id",
            sa.String(length=36),
            sa.ForeignKey("subscriptions.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "panel_account_id",
            sa.String(length=36),
            sa.ForeignKey("panel_accounts.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("slot_index", sa.Integer(), nullable=True),
        sa.Column("panel_username", sa.String(length=64), nullable=True),
        sa.Column("operation", sa.String(length=16), nullable=False),
        sa.Column("generation", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="pending"),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("dedup_key", sa.String(length=160), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="12"),
        sa.Column("next_attempt_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_error", sa.String(length=512), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("dedup_key", name="uq_panel_sync_jobs_dedup_key"),
        sa.CheckConstraint(
            "operation IN ('provision', 'revoke', 'delete', 'reset_usage')",
            name="ck_panel_sync_jobs_operation",
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'succeeded', 'failed', 'superseded')",
            name="ck_panel_sync_jobs_status",
        ),
    )
    op.create_index("ix_panel_sync_jobs_user_id", "panel_sync_jobs", ["user_id"])
    op.create_index("ix_panel_sync_jobs_due", "panel_sync_jobs", ["status", "next_attempt_at"])
    op.create_index("ix_panel_sync_jobs_slot", "panel_sync_jobs", ["user_id", "slot_index"])

    with op.batch_alter_table("admin_users") as batch_op:
        batch_op.add_column(
            sa.Column("session_version", sa.Integer(), nullable=False, server_default="1")
        )

    # --- email_codes: hash-only lookup -------------------------------------------
    with op.batch_alter_table("email_codes") as batch_op:
        batch_op.add_column(sa.Column("email_hash", sa.String(length=64), nullable=True))
        batch_op.alter_column("email", existing_type=sa.String(length=254), nullable=True)
    op.create_index("ix_email_codes_email_hash", "email_codes", ["email_hash"])
    # OTP codes are valid for ten minutes; every row alive at upgrade time is either
    # dead already or about to be, so the backlog is purged instead of being carried
    # forward as plaintext addresses that the application will never read again.
    op.execute("DELETE FROM email_codes")


def downgrade() -> None:
    op.drop_index("ix_email_codes_email_hash", table_name="email_codes")
    with op.batch_alter_table("email_codes") as batch_op:
        batch_op.drop_column("email_hash")
    with op.batch_alter_table("admin_users") as batch_op:
        batch_op.drop_column("session_version")
    op.drop_index("ix_panel_sync_jobs_slot", table_name="panel_sync_jobs")
    op.drop_index("ix_panel_sync_jobs_due", table_name="panel_sync_jobs")
    op.drop_index("ix_panel_sync_jobs_user_id", table_name="panel_sync_jobs")
    op.drop_table("panel_sync_jobs")
    with op.batch_alter_table("panel_accounts") as batch_op:
        batch_op.drop_constraint("ck_panel_accounts_status", type_="check")
        batch_op.create_check_constraint(
            "ck_panel_accounts_status", "status IN ('active', 'disabled', 'deleted')"
        )
        batch_op.drop_column("generation")
