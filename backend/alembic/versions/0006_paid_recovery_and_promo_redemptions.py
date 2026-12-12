"""Track promo redemptions only after verified settlement.

Revision ID: 0006_paid_recovery_promo
Revises: 0005_phase9_indexes_and_checks
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0006_paid_recovery_promo"
down_revision: Union[str, None] = "0005_phase9_indexes_and_checks"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "orders",
        sa.Column("provisioning_status", sa.String(length=16), nullable=False, server_default="complete"),
    )
    op.create_table(
        "promo_redemptions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("promo_code_id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("order_id", sa.String(length=36), nullable=False),
        sa.Column("redeemed_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["promo_code_id"], ["promo_codes.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["order_id"], ["orders.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("promo_code_id", "user_id", name="uq_promo_redemptions_promo_user"),
        sa.UniqueConstraint("order_id", name="uq_promo_redemptions_order"),
    )
    op.create_index("ix_promo_redemptions_promo_code_id", "promo_redemptions", ["promo_code_id"])
    op.create_index("ix_promo_redemptions_user_id", "promo_redemptions", ["user_id"])
    # Prior versions charged promo quota at checkout. Recalculate global usage
    # from settled orders only and preserve each user's historic redemption.
    op.execute(sa.text("""
        INSERT INTO promo_redemptions (id, promo_code_id, user_id, order_id, redeemed_at)
        SELECT MIN(o.id), o.promo_code_id, o.user_id, MIN(o.id), CURRENT_TIMESTAMP
        FROM orders o
        WHERE o.status = 'paid' AND o.promo_code_id IS NOT NULL
        GROUP BY o.promo_code_id, o.user_id
    """))
    op.execute(sa.text("""
        UPDATE promo_codes SET used_count = (
            SELECT COUNT(*) FROM orders o
            WHERE o.promo_code_id = promo_codes.id AND o.status = 'paid'
        )
    """))


def downgrade() -> None:
    op.drop_index("ix_promo_redemptions_user_id", table_name="promo_redemptions")
    op.drop_index("ix_promo_redemptions_promo_code_id", table_name="promo_redemptions")
    op.drop_table("promo_redemptions")
    op.drop_column("orders", "provisioning_status")
