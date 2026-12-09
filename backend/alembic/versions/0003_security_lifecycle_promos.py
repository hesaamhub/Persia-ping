"""Add admin 2FA replay protection, backup codes, and order promo columns

Revision ID: 0003_security_lifecycle_promos
Revises: 0002_admin_launch_ops
Create Date: 2026-12-08 00:00:00.000000
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0003_security_lifecycle_promos"
down_revision: Union[str, None] = "0002_admin_launch_ops"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("admin_users") as batch_op:
        batch_op.add_column(sa.Column("totp_last_step", sa.BigInteger(), nullable=True))
        batch_op.add_column(
            sa.Column("backup_codes_hashes", sa.JSON(), nullable=False, server_default=sa.text("'[]'"))
        )

    with op.batch_alter_table("orders") as batch_op:
        batch_op.add_column(sa.Column("promo_code_id", sa.String(36), nullable=True))
        batch_op.add_column(
            sa.Column("discount_toman", sa.BigInteger(), nullable=False, server_default="0")
        )
        batch_op.add_column(
            sa.Column("bonus_days", sa.Integer(), nullable=False, server_default="0")
        )
        batch_op.create_foreign_key(
            "fk_orders_promo_code_id",
            "promo_codes",
            ["promo_code_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    with op.batch_alter_table("orders") as batch_op:
        batch_op.drop_constraint("fk_orders_promo_code_id", type_="foreignkey")
        batch_op.drop_column("bonus_days")
        batch_op.drop_column("discount_toman")
        batch_op.drop_column("promo_code_id")

    with op.batch_alter_table("admin_users") as batch_op:
        batch_op.drop_column("backup_codes_hashes")
        batch_op.drop_column("totp_last_step")
