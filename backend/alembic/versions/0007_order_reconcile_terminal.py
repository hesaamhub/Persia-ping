"""Add reconciliation lifecycle columns to orders.

Revision ID: 0007_order_reconcile_terminal
Revises: 0006_paid_recovery_promo
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0007_order_reconcile_terminal"
down_revision: Union[str, None] = "0006_paid_recovery_promo"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "orders",
        sa.Column("reconcile_attempts", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "orders",
        sa.Column("reconcile_next_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "orders",
        sa.Column("reconcile_terminal", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_index("ix_orders_reconcile_next_at", "orders", ["reconcile_next_at"])


def downgrade() -> None:
    op.drop_index("ix_orders_reconcile_next_at", table_name="orders")
    op.drop_column("orders", "reconcile_terminal")
    op.drop_column("orders", "reconcile_next_at")
    op.drop_column("orders", "reconcile_attempts")
