"""Phase 9: order idempotency, panel revoke retry state, composite indexes, and check constraints

Keep revision ids at <= 32 characters: Alembic hardcodes the
alembic_version.version_num column as String(32), so a longer id fails on
PostgreSQL with StringDataRightTruncationError when the version row is
written (it silently passes on SQLite, which is all CI runs).

Revision ID: 0005_phase9_indexes_and_checks
Revises: 0004_trial_two_phase_settings
Create Date: 2026-12-09 06:00:00.000000
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0005_phase9_indexes_and_checks"
down_revision: Union[str, None] = "0004_trial_two_phase_settings"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("orders") as batch_op:
        batch_op.add_column(sa.Column("idempotency_key", sa.String(length=128), nullable=True))
        batch_op.create_unique_constraint(
            "uq_orders_user_idempotency_key",
            ["user_id", "idempotency_key"],
        )
        batch_op.create_check_constraint(
            "ck_orders_status",
            "status IN ('pending', 'paid', 'expired', 'failed', 'cancelled')",
        )

    with op.batch_alter_table("panel_accounts") as batch_op:
        batch_op.add_column(
            sa.Column(
                "needs_revoke_retry",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )
        batch_op.add_column(
            sa.Column("revoke_retry_operation", sa.String(length=24), nullable=True)
        )
        batch_op.add_column(
            sa.Column(
                "revoke_retry_count",
                sa.Integer(),
                nullable=False,
                server_default="0",
            )
        )
        batch_op.add_column(
            sa.Column("revoke_retry_after", sa.DateTime(timezone=True), nullable=True)
        )
        batch_op.create_check_constraint(
            "ck_panel_accounts_status",
            "status IN ('active', 'disabled', 'deleted')",
        )

    with op.batch_alter_table("subscriptions") as batch_op:
        batch_op.create_check_constraint(
            "ck_subscriptions_kind",
            "kind IN ('trial', 'free', 'paid')",
        )
        batch_op.create_check_constraint(
            "ck_subscriptions_status",
            "status IN ('active', 'expired', 'revoked')",
        )

    op.create_index(
        "ix_panel_accounts_revoke_retry",
        "panel_accounts",
        ["needs_revoke_retry", "revoke_retry_after"],
        unique=False,
    )
    op.create_index(
        "ix_subscriptions_status_expires_at",
        "subscriptions",
        ["status", "expires_at"],
        unique=False,
    )
    op.create_index(
        "ix_audit_log_action_created_at",
        "audit_log",
        ["action", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_audit_log_action_created_at", table_name="audit_log")
    op.drop_index("ix_subscriptions_status_expires_at", table_name="subscriptions")
    op.drop_index("ix_panel_accounts_revoke_retry", table_name="panel_accounts")

    with op.batch_alter_table("subscriptions") as batch_op:
        batch_op.drop_constraint("ck_subscriptions_status", type_="check")
        batch_op.drop_constraint("ck_subscriptions_kind", type_="check")

    with op.batch_alter_table("panel_accounts") as batch_op:
        batch_op.drop_constraint("ck_panel_accounts_status", type_="check")
        batch_op.drop_column("revoke_retry_after")
        batch_op.drop_column("revoke_retry_count")
        batch_op.drop_column("revoke_retry_operation")
        batch_op.drop_column("needs_revoke_retry")

    with op.batch_alter_table("orders") as batch_op:
        batch_op.drop_constraint("ck_orders_status", type_="check")
        batch_op.drop_constraint("uq_orders_user_idempotency_key", type_="unique")
        batch_op.drop_column("idempotency_key")
