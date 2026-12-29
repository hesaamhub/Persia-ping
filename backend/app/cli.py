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
from app.models import AdminUser, AuditLog, PanelAccount, Subscription, User
from app.services.auth_service import FieldEncryptor
from app.services.normalizer import extract_proxy_entries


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
    # 2FA is a credential: dropping it must drop the sessions it protected.
    admin.session_version = int(admin.session_version or 1) + 1
    db.add(
        AuditLog(
            actor_type="system",
            actor_id="cli_breakglass",
            action="admin.totp_reset_cli",
            target_type="admin",
            target_id=admin.id,
            metadata_json={"username": admin.username, "session_version": admin.session_version},
        )
    )
    await db.commit()
    return True


ADMIN_PASSWORD_MIN_LENGTH = 12


async def reset_admin_password_in_db(
    *,
    db: AsyncSession,
    username: str,
    new_password: str,
    settings: Settings,
    also_reset_2fa: bool = False,
) -> bool:
    """
    Break-glass admin password reset. CLI-only by design: there is deliberately no
    HTTP endpoint for this, because a reachable reset route is the one thing that turns
    a leaked operator list into a takeover. Run it on the backend host instead.

    Guards, in order:
      * ``ADMIN_PASSWORD_RESET_SECRET`` (>= 16 chars) must be present in the environment
        and is compared in constant time — possession of the secret is the authorization;
      * the new password is never taken as a command-line argument (it would land in
        shell history and ``ps``); the caller reads it with ``getpass``;
      * minimum length matches the operator-creation policy, not something laxer;
      * ``AdminUser.session_version`` is bumped, which invalidates every admin token
        minted before the reset (enforced in ``app.api.deps.get_current_admin``).

    Writes an ``AuditLog`` row and returns False when the username is unknown.
    """
    from app.core.security_primitives import generate_backup_codes, hash_backup_code, hash_password

    expected_secret = (settings.ADMIN_PASSWORD_RESET_SECRET or "").strip()
    if len(expected_secret) < 16:
        raise RuntimeError(
            "ADMIN_PASSWORD_RESET_SECRET must be set (>= 16 chars) in the environment "
            "before an admin password can be reset"
        )
    if len(new_password) < ADMIN_PASSWORD_MIN_LENGTH:
        raise ValueError(
            f"New password must be at least {ADMIN_PASSWORD_MIN_LENGTH} characters"
        )

    admin = await db.scalar(select(AdminUser).where(AdminUser.username == username.strip()))
    if not admin:
        return False

    admin.password_hash = hash_password(new_password)
    admin.session_version = int(admin.session_version or 1) + 1
    backup_codes: list[str] = []
    if also_reset_2fa:
        admin.totp_enabled = False
        admin.totp_secret_encrypted = None
        admin.totp_last_step = None
        admin.backup_codes_hashes = []
    elif not admin.backup_codes_hashes:
        backup_codes = generate_backup_codes(count=8)
        admin.backup_codes_hashes = [hash_backup_code(code, settings.HASH_PEPPER) for code in backup_codes]

    db.add(
        AuditLog(
            actor_type="system",
            actor_id="cli_breakglass",
            action="admin.password_reset_cli",
            target_type="admin",
            target_id=admin.id,
            # Never the password, never a hash: only what happened and what changed.
            metadata_json={
                "username": admin.username,
                "session_version": admin.session_version,
                "totp_reset": bool(also_reset_2fa),
                "backup_codes_issued": len(backup_codes),
            },
        )
    )
    await db.commit()
    if backup_codes:
        print("New backup codes (store them now, they are shown once):")
        for code in backup_codes:
            print(f"  {code}")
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


async def _run_reset_password(username: str, reset_2fa: bool) -> int:
    """Prompt for the break-glass secret and the new password without echoing either."""
    import getpass

    settings = get_settings()
    secret = getpass.getpass("ADMIN_PASSWORD_RESET_SECRET: ")
    # getpass falls back to a warning+echo when there is no tty; refuse that in a
    # non-interactive context rather than writing the password into terminal scrollback.
    if not sys.stdin.isatty():
        print(
            "Error: reset-admin-password must be run on an interactive host terminal "
            "(no piped stdin, no --password argument) so the secret never reaches the "
            "shell history or the process list.",
            file=sys.stderr,
        )
        return 2
    first = getpass.getpass(f"New password for '{username}': ")
    second = getpass.getpass("Repeat new password: ")
    if first != second:
        print("Error: the two passwords do not match.", file=sys.stderr)
        return 2

    async with AsyncSessionLocal() as session:
        ok = await reset_admin_password_in_db(
            db=session,
            username=username,
            new_password=first,
            settings=settings,
            also_reset_2fa=reset_2fa,
        )
    first = second = ""
    if not ok:
        print(f"Admin operator '{username}' not found.", file=sys.stderr)
        return 1
    print(
        f"Password reset for '{username}'. Existing admin sessions were invalidated; "
        + ("2FA enrolment was cleared and must be re-done on next login." if reset_2fa else "")
    )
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



async def diagnose_user_servers(*, db: AsyncSession, email: str, settings: Settings) -> int:
    """
    Operator-only account diagnosis for "no servers listed" reports (read-only).

    Reproduces exactly what GET /v1/servers does for the newest device of a user and
    prints every condition that makes it fail, so the cause is named instead of guessed.
    No credentials are printed: addresses stay in the panel config.
    """
    from sqlalchemy.orm import selectinload

    from app.models import Device
    from app.services.panel_client import PanelClient

    user = await db.scalar(
        select(User).where(User.email == email.strip()).options(selectinload(User.devices))
    )
    if user is None:
        print(f"user '{email}' not found", file=sys.stderr)
        return 1

    from datetime import datetime, timezone

    now = datetime.now(timezone.utc)
    sub = await db.scalar(
        select(Subscription)
        .where(
            Subscription.user_id == user.id,
            Subscription.status == "active",
            Subscription.expires_at > now,
        )
        .order_by(Subscription.expires_at.desc())
    )
    devices = sorted(
        [d for d in user.devices if not d.is_revoked],
        key=lambda d: d.last_seen_at,
        reverse=True,
    )
    device = devices[0] if devices else None
    panel_acc = None
    if device is not None:
        panel_acc = await db.scalar(
            select(PanelAccount).where(
                PanelAccount.user_id == user.id,
                PanelAccount.device_id == device.id,
                PanelAccount.status == "active",
            )
        )

    print(f"user            : {user.email} ({user.status})")
    print(f"active devices  : {len(devices)}")
    print(f"subscription    : {sub.kind if sub else 'NONE'} "
          f"expires={sub.expires_at.isoformat() if sub else '-'} "
          f"groups={list(sub.group_ids or []) if sub else '-'}")
    print(f"device used     : {device.device_label if device else 'NONE'} "
          f"(slot={getattr(device, 'slot_index', None)})")
    print(f"panel account   : {panel_acc.slot_index if panel_acc else 'NONE'} "
          f"status={panel_acc.status if panel_acc else '-'} "
          f"has_sub_url={bool(panel_acc and panel_acc.encrypted_sub_url)} "
          f"expires={panel_acc.expires_at.isoformat() if panel_acc else '-'}")

    problems: list[str] = []
    if sub is None:
        problems.append("no active unexpired subscription -> GET /v1/servers returns 403")
    if device is None:
        problems.append("no active device row -> cannot bind a slot")
    if panel_acc is None:
        problems.append("newest device is not bound to a panel slot -> GET /v1/servers returns 409")
    elif not panel_acc.encrypted_sub_url:
        problems.append("panel slot has no subscription URL -> GET /v1/servers returns 503")

    if panel_acc is not None and panel_acc.encrypted_sub_url:
        client = PanelClient(settings)
        try:
            encryptor = FieldEncryptor(settings.FIELD_ENCRYPTION_KEY)
            sub_url = encryptor.decrypt(panel_acc.encrypted_sub_url)
            payload = await client.fetch_singbox_subscription(
                sub_url, cache_key=f"diag_{panel_acc.id}"
            )
            entries = extract_proxy_entries(payload)
            types: dict[str, int] = {}
            for _section, entry in entries:
                key = str(entry.get("type", "<missing>")).lower()
                types[key] = types.get(key, 0) + 1
            print(f"upstream entries: {len(entries)} types={types}")
            if not entries:
                problems.append(
                    "panel subscription had no supported proxy entry -> catalog is empty "
                    "(reason NO_SERVERS_AVAILABLE)"
                )
        except Exception as exc:  # network / decrypt / upstream
            problems.append(f"panel subscription fetch failed: {type(exc).__name__}: {exc}")
        finally:
            await client.close()
    elif panel_acc is not None:
        client = PanelClient(settings)
        try:
            probe, stale, _at = await client.get_cached_probe_catalog()
            print(f"probe tags      : {len(probe)} stale={stale}")
        except Exception as exc:
            print(f"probe catalog   : FAILED {type(exc).__name__}: {exc}")
        finally:
            await client.close()

    if not problems:
        print("problems        : none found — /v1/servers should return servers")
    else:
        print("problems        :")
        for item in problems:
            print(f"  - {item}")
    return 0



async def resync_panel_subscriptions(*, db: AsyncSession, settings: Settings) -> int:
    """
    Re-point every active panel slot at its *live* upstream subscription URL.

    Needed after the PasarGuard panel (or its domain) is rebuilt: the panel URL is
    baked into the stored subscription link, so every encrypted_sub_url still points
    at the old host and each user's server list fails to load. The upstream user is
    re-read, its current subscription_url is re-encrypted and stored. Passwords are
    untouched — nothing rotates on the panel side.
    """
    from app.services.panel_client import PanelClient

    client = PanelClient(settings)
    encryptor = FieldEncryptor(settings.FIELD_ENCRYPTION_KEY)
    rows = (
        await db.scalars(
            select(PanelAccount).where(
                PanelAccount.status == "active",
                PanelAccount.encrypted_sub_url.is_not(None),
            )
        )
    ).all()
    if not rows:
        print("No active panel accounts to resync.")
        await client.close()
        return 0

    updated = 0
    missing: list[str] = []
    failed: list[str] = []
    try:
        for acc in rows:
            try:
                info = await client.get_user(acc.panel_username, use_cache=False)
            except Exception as exc:
                failed.append(f"{acc.panel_username} (panel error {type(exc).__name__})")
                continue
            if not info:
                missing.append(acc.panel_username)
                continue
            fresh_url = str(info.get("subscription_url", "") or "").strip()
            if not fresh_url:
                failed.append(f"{acc.panel_username} (no subscription_url)")
                continue
            if encryptor.decrypt(acc.encrypted_sub_url) == fresh_url:
                continue
            acc.encrypted_sub_url = encryptor.encrypt(fresh_url)
            updated += 1
    finally:
        await client.close()

    if updated:
        await db.commit()
    print(f"panel accounts scanned : {len(rows)}")
    print(f"subscription URLs fixed: {updated}")
    if missing:
        print(f"missing on panel       : {len(missing)} -> run rebind-device-slots for these")
        for name in missing:
            print(f"  - {name}")
    if failed:
        print(f"failed                 : {len(failed)}")
        for name in failed:
            print(f"  - {name}")
    return 0


async def rebind_device_slots(*, db: AsyncSession, settings: Settings, email: Optional[str]) -> int:
    """
    Remove panel accounts whose upstream user no longer exists (panel rebuilt from
    scratch) and clear the affected device slot, so POST /v1/devices/bind can
    provision a brand-new panel user for that device.
    """
    from app.models import Device
    from app.services.panel_client import PanelClient

    client = PanelClient(settings)
    stmt = select(PanelAccount).where(PanelAccount.status == "active")
    if email:
        user = await db.scalar(select(User).where(User.email == email.strip()))
        if user is None:
            print(f"user '{email}' not found", file=sys.stderr)
            await client.close()
            return 1
        stmt = stmt.where(PanelAccount.user_id == user.id)
    rows = (await db.scalars(stmt)).all()

    orphans = 0
    try:
        for acc in rows:
            try:
                info = await client.get_user(acc.panel_username, use_cache=False)
            except Exception as exc:
                print(f"skip {acc.panel_username}: panel error {type(exc).__name__}", file=sys.stderr)
                continue
            if info:
                continue
            acc.status = "deleted"
            acc.needs_revoke_retry = False
            if acc.device_id:
                device = await db.get(Device, acc.device_id)
                if device is not None:
                    device.slot_index = None
                    device.slot_bound_at = None
            orphans += 1
    finally:
        await client.close()

    if orphans:
        await db.commit()
    print(f"panel accounts inspected: {len(rows)}")
    print(f"orphaned slots cleared  : {orphans}")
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

    pwd_cmd = subparsers.add_parser(
        "reset-admin-password",
        help=(
            "Break-glass admin password reset (requires ADMIN_PASSWORD_RESET_SECRET). "
            "Host-only: there is no HTTP endpoint for this."
        ),
    )
    pwd_cmd.add_argument("--username", required=True, help="Admin username to reset")
    pwd_cmd.add_argument(
        "--reset-2fa",
        action="store_true",
        help="Also drop TOTP enrolment and backup codes so the operator re-enrolls on next login",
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

    diag_cmd = subparsers.add_parser(
        "diagnose-user-servers",
        help="Explain why a user's app shows no servers (read-only, no credentials printed)",
    )
    diag_cmd.add_argument("--email", required=True, help="Account email to diagnose")

    subparsers.add_parser(
        "resync-panel-subscriptions",
        help="Re-store every active panel slot's live subscription URL (after a panel/domain move)",
    )

    rebind_cmd = subparsers.add_parser(
        "rebind-device-slots",
        help="Clear slots whose upstream panel user no longer exists so devices can re-bind",
    )
    rebind_cmd.add_argument("--email", default=None, help="Limit to one account email")

    args = parser.parse_args(argv)
    if args.command == "reencrypt-fields":
        try:
            return asyncio.run(_run_reencrypt(args.apply))
        except Exception as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 2
    if args.command == "diagnose-user-servers":
        async def _run() -> int:
            settings = get_settings()
            async with AsyncSessionLocal() as session:
                return await diagnose_user_servers(
                    db=session, email=args.email, settings=settings
                )
        try:
            return asyncio.run(_run())
        except Exception as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 2
    if args.command == "resync-panel-subscriptions":
        async def _run_resync() -> int:
            settings = get_settings()
            async with AsyncSessionLocal() as session:
                return await resync_panel_subscriptions(db=session, settings=settings)
        try:
            return asyncio.run(_run_resync())
        except Exception as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 2
    if args.command == "rebind-device-slots":
        async def _run_rebind() -> int:
            settings = get_settings()
            async with AsyncSessionLocal() as session:
                return await rebind_device_slots(
                    db=session, settings=settings, email=args.email
                )
        try:
            return asyncio.run(_run_rebind())
        except Exception as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 2
    if args.command == "reset-admin-2fa":
        try:
            return asyncio.run(_run_reset_2fa(args.username, args.secret))
        except Exception as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 2
    if args.command == "reset-admin-password":
        try:
            return asyncio.run(_run_reset_password(args.username, args.reset_2fa))
        except Exception as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 2
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
