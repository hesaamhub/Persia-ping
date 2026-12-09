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
from app.models import AdminUser, AuditLog, PanelAccount
from app.services.auth_service import FieldEncryptor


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


def _looks_encrypted(value: str) -> bool:
    """Fernet tokens are url-safe base64 that always start with the version byte 0x80 -> 'gAAAA'."""
    return value.startswith("gAAAA")


async def reencrypt_plaintext_fields(*, db: AsyncSession, settings: Settings, apply: bool) -> int:
    """
    Re-encrypt sensitive columns that were stored as plaintext.

    FieldEncryptor.encrypt() is a no-op when FIELD_ENCRYPTION_KEY is empty, so a host
    bootstrapped without that key silently wrote plaintext. Values that are not valid
    Fernet tokens are re-encrypted with the configured key; the plaintext itself
    (subscription URL, TOTP secret) never changes.
    """
    key = (settings.FIELD_ENCRYPTION_KEY or "").strip()
    if not key:
        raise RuntimeError("FIELD_ENCRYPTION_KEY must be set before re-encrypting fields")
    encryptor = FieldEncryptor(key)

    changed = 0

    panel_accounts = (
        await db.scalars(select(PanelAccount).where(PanelAccount.encrypted_sub_url.is_not(None)))
    ).all()
    for account in panel_accounts:
        value = account.encrypted_sub_url or ""
        if not value or _looks_encrypted(value):
            continue
        print(f"panel_accounts.{account.panel_username}: plaintext subscription URL")
        if apply:
            account.encrypted_sub_url = encryptor.encrypt(value)
            db.add(
                AuditLog(
                    actor_type="system",
                    actor_id="cli_reencrypt",
                    action="panel_account.sub_url_reencrypted",
                    target_type="panel_account",
                    target_id=account.id,
                    metadata_json={"panel_username": account.panel_username},
                )
            )
        changed += 1

    admins = (
        await db.scalars(select(AdminUser).where(AdminUser.totp_secret_encrypted.is_not(None)))
    ).all()
    for admin in admins:
        value = admin.totp_secret_encrypted or ""
        if not value or _looks_encrypted(value):
            continue
        print(f"admin_users.{admin.username}: plaintext TOTP secret (secret itself is unchanged)")
        if apply:
            admin.totp_secret_encrypted = encryptor.encrypt(value)
            db.add(
                AuditLog(
                    actor_type="system",
                    actor_id="cli_reencrypt",
                    action="admin.totp_secret_reencrypted",
                    target_type="admin",
                    target_id=admin.id,
                    metadata_json={"username": admin.username},
                )
            )
        changed += 1

    if apply:
        await db.commit()
    return changed


async def _run_reencrypt(apply: bool) -> int:
    settings = get_settings()
    async with AsyncSessionLocal() as session:
        changed = await reencrypt_plaintext_fields(db=session, settings=settings, apply=apply)
    if not changed:
        print("Nothing to do: every sensitive field is already encrypted.")
        return 0
    if apply:
        print(f"Re-encrypted {changed} field(s).")
    else:
        print(f"{changed} field(s) would be re-encrypted. Re-run with --apply to write them.")
    return 0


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

    reencrypt_cmd = subparsers.add_parser(
        "reencrypt-fields",
        help="Re-encrypt sensitive columns that were written as plaintext (needs FIELD_ENCRYPTION_KEY)",
    )
    reencrypt_cmd.add_argument(
        "--apply",
        action="store_true",
        help="Write the changes (default is a dry run that only reports what would change)",
    )

    args = parser.parse_args(argv)
    if args.command == "reencrypt-fields":
        try:
            return asyncio.run(_run_reencrypt(args.apply))
        except Exception as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 2
    if args.command == "reset-admin-2fa":
        try:
            return asyncio.run(_run_reset_2fa(args.username, args.secret))
        except Exception as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 2
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
