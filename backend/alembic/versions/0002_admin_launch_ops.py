"""Add admin RBAC columns, promo_codes, and server_nodes tables

Revision ID: 0002_admin_launch_ops
Revises: 0001_initial_schema
Create Date: 2026-12-07 00:00:00.000000
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_admin_launch_ops"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("admin_users", sa.Column("email", sa.String(254), nullable=True))
    op.add_column(
        "admin_users",
        sa.Column("role", sa.String(24), nullable=False, server_default="super_admin"),
    )

    op.create_table(
        "promo_codes",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("code", sa.String(32), nullable=False, unique=True),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("value", sa.Integer(), nullable=False),
        sa.Column("max_uses", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("used_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_promo_codes_code", "promo_codes", ["code"], unique=True)

    op.create_table(
        "server_nodes",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("country_code", sa.String(8), nullable=False),
        sa.Column("country_en", sa.String(64), nullable=False),
        sa.Column("city_en", sa.String(64), nullable=False),
        sa.Column("group_id", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("protocol", sa.String(32), nullable=False, server_default="VLESS Reality"),
        sa.Column("host", sa.String(255), nullable=False, unique=True),
        sa.Column("ping_ms", sa.Integer(), nullable=False, server_default="40"),
        sa.Column("load_pct", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("active_tunnels", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_tunnels", sa.Integer(), nullable=False, server_default="800"),
        sa.Column("status", sa.String(20), nullable=False, server_default="online"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("server_nodes")
    op.drop_index("ix_promo_codes_code", table_name="promo_codes")
    op.drop_table("promo_codes")
    op.drop_column("admin_users", "role")
    op.drop_column("admin_users", "email")
