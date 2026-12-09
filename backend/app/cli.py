from __future__ import annotations

import argparse
import asyncio
import hmac
import sys
from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.db.session import AsyncSessionLocal
from app.models import AdminUser, AuditLog


async def reset_admin_2fa_in_db(
    *,
    db: AsyncSession,
    username: str,
    provided_secret: str,
    settings: Settings,
) -> bool:
    """
    Break-glass TOTP 2FA reset for an operator who lost both authenticator and backup codes.
    Requires ADMIN_2FA_RESET_SECRET to be configured and matched in constant time.
    Never exposed over HTTP.
    """
    expected_secret = (settings.ADMIN_2FA_RESET_SECRET or "").strip()
    if len(expected_secret) < 16:
        raise RuntimeError(
            "ADMIN_2FA_RESET_SECRET must be set (>= 16 chars) in environment before resetting admin 2FA"
        )
    if not provided_secret or not hmac.compare_digest(provided_secret.strip(), expected_secret):
        raise PermissionError("Invalid ADMIN_2FA_RESET_SECRET")

    admin = await db.scalar(select(AdminUser).where(AdminUser.username == username.strip()))
    if not admin:
        return False

    admin.totp_enabled = False
    admin.totp_secret_encrypted = None
    admin.totp_last_step = None
    admin.backup_codes_hashes = []
    db.add(
        AuditLog(
            actor_type="system",
            actor_id="cli_breakglass",
            action="admin.totp_reset_cli",
            target_type="admin",
            target_id=admin.id,
            metadata_json={"username": admin.username},
        )
    )
    await db.commit()
    return True


async def _run_reset_2fa(username: str, secret: Optional[str]) -> int:
    settings = get_settings()
    effective_secret = secret if secret is not None else settings.ADMIN_2FA_RESET_SECRET
    async with AsyncSessionLocal() as session:
        ok = await reset_admin_2fa_in_db(
            db=session,
            username=username,
            provided_secret=effective_secret,
            settings=settings,
        )
    if not ok:
        print(f"Admin operator '{username}' not found.", file=sys.stderr)
        return 1
    print(f"2FA reset complete for '{username}'. The operator must re-enroll TOTP on next login.")
    return 0


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli", description="Persia Ping ops CLI")
    subparsers = parser.add_subparsers(dest="command", required=True)

    reset_cmd = subparsers.add_parser(
        "reset-admin-2fa",
        help="Break-glass reset of an admin operator's TOTP 2FA (requires ADMIN_2FA_RESET_SECRET)",
    )
    reset_cmd.add_argument("--username", required=True, help="Admin username to reset")
    reset_cmd.add_argument(
        "--secret",
        default=None,
        help="Break-glass secret (defaults to ADMIN_2FA_RESET_SECRET env var)",
    )

    args = parser.parse_args(argv)
    if args.command == "reset-admin-2fa":
        try:
            return asyncio.run(_run_reset_2fa(args.username, args.secret))
        except Exception as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 2
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
