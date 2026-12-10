"""Migrate app_settings 'trial' row to explicit two-phase trial fields

Revision ID: 0004_trial_two_phase_settings
Revises: 0003_security_lifecycle_promos
Create Date: 2026-12-09 00:00:00.000000
"""
from __future__ import annotations

import json
from typing import Any, Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0004_trial_two_phase_settings"
down_revision: Union[str, None] = "0003_security_lifecycle_promos"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _migrate_trial_json(raw: dict[str, Any]) -> dict[str, Any]:
    trial_days = max(1, int(raw.get("trial_days") or 3))
    if raw.get("trial_daily_mb") is not None:
        trial_daily_mb = max(1, int(raw["trial_daily_mb"]))
    elif raw.get("trial_data_gb") is not None:
        trial_daily_mb = max(1, (max(1, int(raw["trial_data_gb"])) * 1024) // trial_days)
    else:
        trial_daily_mb = 1024

    if raw.get("post_trial_daily_mb") is not None:
        post_trial_daily_mb = max(1, int(raw["post_trial_daily_mb"]))
    else:
        post_trial_daily_mb = 100

    raw_groups = raw.get("trial_group_ids") or [1, 6]
    cleaned_groups = sorted({int(g) for g in raw_groups if int(g) in (1, 6)}) or [1, 6]

    return {
        "trial_enabled": bool(raw.get("trial_enabled", True)),
        "trial_days": trial_days,
        "trial_daily_mb": trial_daily_mb,
        "post_trial_daily_mb": post_trial_daily_mb,
        "trial_group_ids": cleaned_groups,
        "show_no_logs_claim": bool(raw.get("show_no_logs_claim", True)),
    }


def upgrade() -> None:
    bind = op.get_bind()
    row = bind.execute(
        sa.text("SELECT value_json FROM app_settings WHERE key = :k"),
        {"k": "trial"},
    ).fetchone()
    if not row:
        return

    val = row[0]
    if isinstance(val, str):
        try:
            parsed = json.loads(val)
        except Exception:
            parsed = {}
    elif isinstance(val, dict):
        parsed = dict(val)
    else:
        parsed = {}

    migrated = _migrate_trial_json(parsed)
    app_settings = sa.table(
        "app_settings",
        sa.column("key", sa.String(64)),
        sa.column("value_json", sa.JSON()),
    )
    bind.execute(
        app_settings.update()
        .where(app_settings.c.key == "trial")
        .values(value_json=migrated)
    )


def downgrade() -> None:
    # Non-destructive data migration: keep existing trial_days / trial_daily_mb / post_trial_daily_mb intact
    return None
