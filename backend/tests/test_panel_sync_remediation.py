"""Behaviour tests for the 13-finding remediation round.

Each test names the finding it protects, and asserts the *observable* contract
(HTTP status + persisted state) rather than source text. Fixtures, the panel double and
the admin bootstrap helpers are reused from tests/test_api_integration.py.
"""
from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import pytest
from httpx import AsyncClient
from sqlalchemy import select

from app.models import (
    AuditLog,
    EmailCode,
    PanelAccount,
    PanelSyncJob,
    RefreshToken,
    Subscription,
    User,
)
from app.services.guard_panel_client import GuardPanelClient
from app.services.normalizer import resolve_group_id
from app.services.panel_sync import (
    PROVISION,
    REVOKE,
    backoff_seconds,
    dedup_key,
    enqueue_panel_job,
    process_panel_sync_jobs,
    resolve_provisioning_status,
)
from app.services.provisioning import purge_expired_email_codes
from tests.test_api_integration import (
    FakePanelClient,
    _create_and_login_admin,
    _enable_email_otp,
    _login_via_email,
    test_ctx,
)

__all__ = ["test_ctx"]


def _panel(ctx: dict[str, Any]) -> FakePanelClient:
    """The shared panel double, whose .outage switch simulates an upstream failure."""
    return ctx["panel"]


async def _slots(db: Any, user_id: str) -> list[PanelAccount]:
    return list((await db.scalars(
        select(PanelAccount).where(PanelAccount.user_id == user_id).order_by(PanelAccount.slot_index)
    )).all())


async def _jobs(db: Any, user_id: str) -> list[PanelSyncJob]:
    return list((await db.scalars(
        select(PanelSyncJob).where(PanelSyncJob.user_id == user_id).order_by(PanelSyncJob.created_at)
    )).all())


# --------------------------------------------------------------------------------------
# Finding 2 — a panel error must never look like provisioning success
# --------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_f2_admin_create_user_with_panel_down_returns_pending_not_success(
    test_ctx: dict[str, Any],
) -> None:
    """Create/extend/update must queue durable work and say so, instead of 500 or fake OK."""
    panel = _panel(test_ctx)
    client: AsyncClient = test_ctx["client"]
    session_factory = test_ctx["session_factory"]
    admin_headers, _, _ = await _create_and_login_admin(test_ctx, username="f2_admin")

    panel.outage = True
    created = await client.post(
        "/admin/api/users",
        headers=admin_headers,
        json={"email": "f2@gmail.com", "days": 30, "max_devices": 2, "include_gaming": True},
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["subscription"]["provisioning_status"] == "pending"

    async with session_factory() as db:
        user = await db.scalar(select(User).where(User.email == "f2@gmail.com"))
        assert user is not None
        slots = await _slots(db, user.id)
        assert len(slots) == 2
        # No slot may claim to be live without a credential.
        for acc in slots:
            assert acc.encrypted_sub_url is None
            assert acc.status == "pending"
        jobs = await _jobs(db, user.id)
        assert len(jobs) == 2
        assert {job.operation for job in jobs} == {PROVISION}
        assert all(job.status == "pending" for job in jobs)
        assert all(job.panel_username for job in jobs)
        user_id = user.id
        slot_names = [acc.panel_username for acc in slots]

    # Panel recovers: the queued jobs finish the work with the SAME upstream identities.
    panel.outage = False
    async with session_factory() as db:
        stats = await process_panel_sync_jobs(
            db=db, panel_client=panel, settings=test_ctx["settings"], now=datetime.now(timezone.utc)
        )
    assert stats["succeeded"] == 2

    async with session_factory() as db:
        assert await resolve_provisioning_status(db, user_id) == "provisioned"
        for acc in await _slots(db, user_id):
            assert acc.status == "active"
            assert acc.encrypted_sub_url
        assert sorted(name for name in panel.create_calls) == sorted(slot_names)
        assert len(set(panel.create_calls)) == 2, "a retry must not invent new panel users"


@pytest.mark.asyncio
async def test_f2_duplicate_enqueue_is_idempotent(test_ctx: dict[str, Any]) -> None:
    """Re-running the same intent must not queue the job twice (sub.id:slot:op:generation)."""
    session_factory = test_ctx["session_factory"]
    admin_headers, _, _ = await _create_and_login_admin(test_ctx, username="f2b_admin")
    client: AsyncClient = test_ctx["client"]
    created = await client.post(
        "/admin/api/users",
        headers=admin_headers,
        json={"email": "f2b@gmail.com", "days": 30, "max_devices": 1, "include_gaming": False},
    )
    assert created.status_code == 201
    user_id = created.json()["id"]

    async with session_factory() as db:
        sub = await db.scalar(select(Subscription).where(Subscription.user_id == user_id))
        acc = (await _slots(db, user_id))[0]
        first = await enqueue_panel_job(
            db=db, user_id=user_id, operation=PROVISION, generation=acc.generation,
            subscription_id=sub.id, panel_account_id=acc.id, slot_index=1,
            panel_username=acc.panel_username,
        )
        await db.commit()
        jobs = await _jobs(db, user_id)
        assert len(jobs) == 1
        again = await enqueue_panel_job(
            db=db, user_id=user_id, operation=PROVISION, generation=acc.generation,
            subscription_id=sub.id, panel_account_id=acc.id, slot_index=1,
            panel_username=acc.panel_username,
        )
        await db.commit()
        assert again.id == first.id
        assert len(await _jobs(db, user_id)) == 1
        assert first.dedup_key == dedup_key(sub.id, 1, PROVISION, acc.generation)


@pytest.mark.asyncio
async def test_f2_backoff_is_exponential_and_capped() -> None:
    assert backoff_seconds(0) == 60
    assert backoff_seconds(1) == 120
    assert backoff_seconds(3) == 480
    assert backoff_seconds(30) == 3600


# --------------------------------------------------------------------------------------
# Finding 1 — blocking must cut access even when the panel is down
# --------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_f1_block_with_panel_outage_still_revokes_locally(
    test_ctx: dict[str, Any],
) -> None:
    panel = _panel(test_ctx)
    client: AsyncClient = test_ctx["client"]
    session_factory = test_ctx["session_factory"]
    admin_headers, _, _ = await _create_and_login_admin(test_ctx, username="f1_admin")

    await client.post(
        "/admin/api/users",
        headers=admin_headers,
        json={"email": "f1@gmail.com", "days": 30, "max_devices": 1, "include_gaming": True},
    )
    tokens = await _login_via_email(test_ctx, "f1@gmail.com", "device-f1-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    assert (await client.post("/v1/devices/bind", headers=headers)).status_code == 200

    async with session_factory() as db:
        user = await db.scalar(select(User).where(User.email == "f1@gmail.com"))
        user_id = user.id
        before = (await _slots(db, user_id))[0]
        old_generation = before.generation
        assert before.encrypted_sub_url

    panel.outage = True
    blocked = await client.post(
        "/admin/api/users/{user_id}/block".format(user_id=user_id),
        headers=admin_headers,
        json={"blocked": True, "reason": "abuse"},
    )
    # Honest answer: the cutoff is applied, panel synchronisation is still owed.
    assert blocked.status_code == 202, blocked.text
    assert blocked.json()["panel_sync_pending"] is True

    async with session_factory() as db:
        user = await db.get(User, user_id)
        assert user.status == "blocked"
        acc = (await _slots(db, user_id))[0]
        assert acc.status == "disabled"
        # The stale credential is gone, so the blocked session cannot keep using it.
        assert acc.encrypted_sub_url is None
        assert acc.needs_revoke_retry is True
        assert acc.revoke_retry_operation == REVOKE
        assert acc.generation == old_generation + 1
        jobs = await _jobs(db, user_id)
        revoke_jobs = [job for job in jobs if job.operation == REVOKE]
        assert len(revoke_jobs) == 1
        assert revoke_jobs[0].status == "pending"
        assert revoke_jobs[0].generation == old_generation + 1
        # Every refresh token of the blocked account is revoked.
        live = (await db.scalars(
            select(RefreshToken).where(
                RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None)
            )
        )).all()
        assert list(live) == []

    # /v1/servers can no longer serve the blocked device.
    servers = await client.get("/v1/servers", headers=headers)
    assert servers.status_code in (401, 403, 409), servers.text

    # Panel recovers -> the queued revoke runs and clears the retry state.
    panel.outage = False
    async with session_factory() as db:
        stats = await process_panel_sync_jobs(db=db, panel_client=panel, settings=test_ctx["settings"])
        assert stats["succeeded"] >= 1
        acc = (await _slots(db, user_id))[0]
        assert acc.needs_revoke_retry is False
        assert panel.revoke_calls, "the panel must actually have been called"


@pytest.mark.asyncio
async def test_f1_unblock_queues_new_generation_instead_of_clearing_flag(
    test_ctx: dict[str, Any],
) -> None:
    panel = _panel(test_ctx)
    client: AsyncClient = test_ctx["client"]
    session_factory = test_ctx["session_factory"]
    admin_headers, _, _ = await _create_and_login_admin(test_ctx, username="f1u_admin")

    created = await client.post(
        "/admin/api/users",
        headers=admin_headers,
        json={"email": "f1u@gmail.com", "days": 30, "max_devices": 1, "include_gaming": True},
    )
    user_id = created.json()["id"]

    async with session_factory() as db:
        gen_after_create = (await _slots(db, user_id))[0].generation
        revoke_ids_before = {j.id for j in await _jobs(db, user_id)}

    assert (await client.post(
        f"/admin/api/users/{user_id}/block", headers=admin_headers, json={"blocked": True, "reason": "x"}
    )).status_code == 200

    async with session_factory() as db:
        acc = (await _slots(db, user_id))[0]
        gen_after_block = acc.generation
        assert gen_after_block == gen_after_create + 1

    panel.outage = True
    unblocked = await client.post(
        f"/admin/api/users/{user_id}/block", headers=admin_headers, json={"blocked": False, "reason": "cleared"}
    )
    assert unblocked.status_code == 202, unblocked.text

    async with session_factory() as db:
        acc = (await _slots(db, user_id))[0]
        assert acc.status == "pending", "unblock must not hand back a usable slot"
        assert acc.generation == gen_after_block + 1
        jobs = await _jobs(db, user_id)
        fresh = [j for j in jobs if j.id not in revoke_ids_before and j.operation == PROVISION]
        assert fresh, "unblock must create a new provisioning operation"
        assert max(j.generation for j in fresh) == acc.generation
        # No pending operation may still target an older generation of this slot.
        stale = [
            j for j in jobs
            if j.status == "pending" and j.operation == PROVISION and j.generation < acc.generation
        ]
        assert stale == []
        # The old revoke intent is finished, not pending.
        assert all(j.generation >= gen_after_block for j in jobs if j.status == "pending")


@pytest.mark.asyncio
async def test_f1_queued_provision_is_superseded_by_a_later_block(test_ctx: dict[str, Any]) -> None:
    """A provision queued for generation N must not run after a generation N+1 revoke."""
    session_factory = test_ctx["session_factory"]
    panel = _panel(test_ctx)
    client: AsyncClient = test_ctx["client"]
    admin_headers, _, _ = await _create_and_login_admin(test_ctx, username="f1s_admin")
    panel.outage = True
    created = await client.post(
        "/admin/api/users",
        headers=admin_headers,
        json={"email": "f1s@gmail.com", "days": 30, "max_devices": 1, "include_gaming": True},
    )
    user_id = created.json()["id"]
    panel.outage = False

    async with session_factory() as db:
        acc = (await _slots(db, user_id))[0]
        assert acc.status == "pending"
        # Unblock-style re-provision intent is queued at the current generation...
        old_job = await enqueue_panel_job(
            db=db, user_id=user_id, operation=PROVISION, generation=acc.generation,
            subscription_id=acc.subscription_id, panel_account_id=acc.id,
            slot_index=acc.slot_index, panel_username=acc.panel_username,
            payload={"group_ids": [1, 6, 7], "expires_at": acc.expires_at.isoformat()},
        )
        await db.commit()
        # ...then a revoke at a newer generation supersedes it.
        acc.generation += 1
        new_job = await enqueue_panel_job(
            db=db, user_id=user_id, operation=REVOKE, generation=acc.generation,
            subscription_id=acc.subscription_id, panel_account_id=acc.id,
            slot_index=acc.slot_index, panel_username=acc.panel_username,
        )
        await db.commit()
        assert old_job.id != new_job.id
        await db.refresh(old_job)
        assert old_job.status == "superseded"
        stats = await process_panel_sync_jobs(db=db, panel_client=panel, settings=test_ctx["settings"])
        assert stats["succeeded"] == 1
        assert panel.create_calls == [], "a superseded provision must never reach the panel"


# --------------------------------------------------------------------------------------
# Finding 3 — group attribution may never guess
# --------------------------------------------------------------------------------------


def test_f3_resolver_never_defaults_to_group_one() -> None:
    probe_map = {"🇳🇱 Amsterdam": 1}
    # Known tag from panel metadata.
    assert resolve_group_id("🇳🇱 Amsterdam", {"tag": "🇳🇱 Amsterdam"}, tag_to_group=probe_map) == 1
    # Unknown tag, no metadata -> None (drop), NOT 1.
    assert resolve_group_id("🇹🇷 Turkey Gaming", {"tag": "🇹🇷 Turkey Gaming"}, tag_to_group=probe_map) is None
    # Empty/stale probe map must not invent anything either.
    assert resolve_group_id("🇩🇪 Frankfurt", {"tag": "🇩🇪 Frankfurt"}, tag_to_group={}) is None
    assert resolve_group_id("x", {"tag": "x"}, tag_to_group=None, panel_client=None) is None
    # Explicit panel metadata wins over the tag map.
    assert resolve_group_id(
        "🇩🇪 Frankfurt", {"tag": "🇩🇪 Frankfurt", "group_id": 6}, tag_to_group={"🇩🇪 Frankfurt": 1}
    ) == 6
    # Out-of-range metadata is rejected instead of accepted.
    assert resolve_group_id("t", {"tag": "t", "group_id": 99}, tag_to_group={"t": 1}) == 1
    assert resolve_group_id("t", {"tag": "t", "group_id": 99}, tag_to_group={}) is None


def test_f3_guard_resolver_uses_service_metadata_not_names() -> None:
    from app.core.config import Settings

    client = GuardPanelClient(
        Settings(
            PANEL_PROVIDER="guard",
            PANEL_BASE_URL="https://guard.example.invalid",
            PANEL_API_KEY="k",
            GUARD_TRIAL_SERVICE_ID=4,
            GUARD_PAID_SERVICE_ID=1,
            GUARD_SERVICE_GROUPS="14:7",
        )
    )
    # A node merely *called* "Gaming" is not group 7.
    assert client.group_id_for_tag("🇩🇪 Frankfurt Gaming") is None
    assert client.group_id_for_entry({"tag": "Frankfurt Gaming"}) is None
    # Only the explicitly configured service id can reach the paid-only group.
    assert client.group_id_for_entry({"tag": "x", "pp_service_id": 14}) == 7
    assert client.group_id_for_entry({"tag": "x", "pp_service_id": 999}) is None
    assert client.group_id_for_entry({"tag": "x", "pp_service_id": 1}) == 1


@pytest.mark.asyncio
async def test_f3_unmapped_nodes_are_dropped_from_the_user_catalog(
    test_ctx: dict[str, Any],
) -> None:
    """A node absent from the probe metadata must not be served as group 1."""
    client: AsyncClient = test_ctx["client"]
    panel: FakePanelClient = test_ctx["panel"]
    await client.post(
        "/admin/api/users",
        headers=(await _create_and_login_admin(test_ctx, username="f3_admin"))[0],
        json={"email": "f3@gmail.com", "days": 30, "max_devices": 1, "include_gaming": False},
    )
    tokens = await _login_via_email(test_ctx, "f3@gmail.com", "device-f3-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    assert (await client.post("/v1/devices/bind", headers=headers)).status_code == 200

    async def mystery_tags(subscription_url: str, cache_key: str) -> dict[str, Any]:
        _ = subscription_url, cache_key
        return {
            "outbounds": [
                {"tag": "totally-unknown-node", "type": "vless", "server": "203.0.113.9"},
                {"tag": "🇳🇱🇮🇷 Amsterdam Crown echVPN", "type": "vless", "server": "198.51.100.1"},
            ],
            "endpoints": [],
        }

    panel.fetch_singbox_subscription = mystery_tags  # type: ignore[method-assign]
    resp = await client.get("/v1/servers", headers=headers)
    assert resp.status_code == 200, resp.text
    payload = resp.json()
    # The unmapped node must not appear, while the probe-known node still does.
    assert payload["dropped_unmapped"] == 1
    assert len(payload["servers"]) == 1
    tags = [entry.get("outbound", {}).get("tag", "") for entry in payload["servers"]]
    assert not any("unknown" in tag for tag in tags), tags


# --------------------------------------------------------------------------------------
# Finding 4 — no PII left behind after account deletion
# --------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_f4_otp_rows_are_hash_only_and_purged_on_delete(test_ctx: dict[str, Any]) -> None:
    client: AsyncClient = test_ctx["client"]
    await _enable_email_otp(test_ctx)
    limiter = client._transport.app.state.rate_limiter  # type: ignore[attr-defined]

    await client.post("/v1/auth/email/request", json={"email": "PII@Gmail.com", "device_id": "device-pii-0001"})
    async with test_ctx["session_factory"]() as db:
        rows = list((await db.scalars(select(EmailCode))).all())
        assert rows, "an OTP row should exist"
        for row in rows:
            # Only the keyed hash is stored; never the address.
            assert row.email is None
            assert row.email_hash and len(row.email_hash) == 64
        assert "pii@gmail.com" not in repr([r.email for r in rows])

    limiter.reset_memory()
    tokens = await _login_via_email(test_ctx, "pii@gmail.com", "device-pii-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    # A second code request so there is an unconsumed row left at deletion time.
    limiter.reset_memory()
    await client.post("/v1/auth/email/request", json={"email": "pii@gmail.com", "device_id": "device-pii-0001"})
    async with test_ctx["session_factory"]() as db:
        remaining = list((await db.scalars(select(EmailCode))).all())
        assert remaining

    deleted = await client.post("/v1/account/delete", headers=headers, json={})
    assert deleted.status_code == 200, deleted.text

    async with test_ctx["session_factory"]() as db:
        user = await db.scalar(select(User).where(User.email == "pii@gmail.com"))
        assert user is None, "the account row must be anonymised"
        leftover = list((await db.scalars(select(EmailCode))).all())
        assert leftover == [], "deleting an account must purge its OTP rows"


@pytest.mark.asyncio
async def test_f4_expired_otp_rows_are_swept(test_ctx: dict[str, Any]) -> None:
    client: AsyncClient = test_ctx["client"]
    session_factory = test_ctx["session_factory"]
    await _enable_email_otp(test_ctx)
    limiter = client._transport.app.state.rate_limiter  # type: ignore[attr-defined]
    await client.post("/v1/auth/email/request", json={"email": "sweep@gmail.com", "device_id": "device-sw-0001"})
    limiter.reset_memory()
    await client.post("/v1/auth/email/request", json={"email": "old@gmail.com", "device_id": "device-sw-0002"})

    async with session_factory() as db:
        rows = list((await db.scalars(select(EmailCode))).all())
        assert len(rows) == 2
        # Age one row past both its validity window and the retention grace.
        rows[0].expires_at = datetime.now(timezone.utc) - timedelta(hours=2)
        await db.commit()
        purged = await purge_expired_email_codes(db=db, settings=test_ctx["settings"])
        assert purged == 1
        survivors = list((await db.scalars(select(EmailCode))).all())
        assert len(survivors) == 1


# --------------------------------------------------------------------------------------
# Finding 5 — admin password recovery invalidates old sessions
# --------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_f5_password_reset_invalidates_existing_admin_tokens(test_ctx: dict[str, Any]) -> None:
    from app.cli import reset_admin_password_in_db
    from app.models import AdminUser

    client: AsyncClient = test_ctx["client"]
    session_factory = test_ctx["session_factory"]
    admin_headers, _secret, _codes = await _create_and_login_admin(test_ctx, username="f5_admin")

    before = await client.get("/admin/api/me", headers=admin_headers)
    assert before.status_code == 200

    settings = test_ctx["settings"]
    object.__setattr__(settings, "ADMIN_PASSWORD_RESET_SECRET", "a-break-glass-secret-value")
    async with session_factory() as db:
        ok = await reset_admin_password_in_db(
            db=db,
            username="f5_admin",
            new_password="brand-new-passphrase-2026",
            settings=settings,
        )
        assert ok is True
        admin = await db.scalar(select(AdminUser).where(AdminUser.username == "f5_admin"))
        assert admin is not None
        assert admin.session_version == 2

    # The token minted before the reset is now worthless.
    after = await client.get("/admin/api/me", headers=admin_headers)
    assert after.status_code == 401
    assert after.json()["detail"]["code"] == "ADMIN_SESSION_REVOKED"

    async with session_factory() as db:
        audit = list((await db.scalars(
            select(AuditLog).where(AuditLog.action == "admin.password_reset_cli")
        )).all())
        assert len(audit) == 1
        assert "brand-new-passphrase" not in str(audit[0].metadata_json)


@pytest.mark.asyncio
async def test_f5_reset_requires_the_break_glass_secret(test_ctx: dict[str, Any]) -> None:
    from app.cli import reset_admin_password_in_db

    session_factory = test_ctx["session_factory"]
    settings = test_ctx["settings"]
    object.__setattr__(settings, "ADMIN_PASSWORD_RESET_SECRET", "")
    async with session_factory() as db:
        with pytest.raises(RuntimeError):
            await reset_admin_password_in_db(
                db=db, username="ghost", new_password="long-enough-password", settings=settings
            )
        with pytest.raises(ValueError):
            object.__setattr__(settings, "ADMIN_PASSWORD_RESET_SECRET", "a-break-glass-secret-value")
            await reset_admin_password_in_db(
                db=db, username="ghost", new_password="short", settings=settings
            )


# --------------------------------------------------------------------------------------
# Finding 10 — no PBKDF2 on the event loop, equal cost for unknown users
# --------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_f10_unknown_admin_still_costs_one_hash_and_runs_off_loop(
    test_ctx: dict[str, Any],
) -> None:
    import app.api.admin.routes as admin_routes

    client: AsyncClient = test_ctx["client"]
    calls: list[tuple[str, str]] = []
    loop_thread = asyncio.get_running_loop()
    threads: list[str] = []

    def spy_verify(password: str, stored_hash: str) -> bool:
        import threading

        calls.append((password, stored_hash[:16]))
        threads.append(threading.get_ident())
        return False

    monkey = pytest.MonkeyPatch()
    monkey.setattr(admin_routes, "verify_password", spy_verify)
    monkey.setattr(admin_routes, "_DUMMY_ADMIN_PASSWORD_HASH", "pbkdf2_sha256$1$aa$bb")
    try:
        unknown = await client.post(
            "/admin/api/auth/login", json={"username": "nobody", "password": "whatever-1"}
        )
        known = await client.post(
            "/admin/api/auth/login", json={"username": "NOBODY", "password": "whatever-2"}
        )
        confirm = await client.post(
            "/admin/api/auth/totp/confirm",
            json={"username": "nobody", "password": "whatever-3", "totp_code": "123456"},
        )
    finally:
        monkey.undo()

    assert unknown.status_code == 401
    assert known.status_code == 401
    assert confirm.status_code == 401
    # Same payload and status for an unknown user on both entry points.
    assert unknown.json() == known.json() == confirm.json()
    # Exactly one PBKDF2 attempt per request — including the unknown-user path.
    assert len(calls) == 3, calls
    # And never on the event loop thread.
    assert len(threads) == 3
    import threading

    assert threading.get_ident() not in threads, "PBKDF2 must not run on the event loop"


@pytest.mark.asyncio
async def test_f10_username_casing_shares_one_rate_limit_bucket(test_ctx: dict[str, Any]) -> None:
    """`Admin` and `admin` must draw from the same 2FA attempt budget."""
    client: AsyncClient = test_ctx["client"]
    limiter = client._transport.app.state.rate_limiter  # type: ignore[attr-defined]
    limiter.reset_memory()

    statuses = []
    for variant in ("RATeAdmin", "rateadmin", "RateAdmin", "rAtEaDmIn", "RATEADMIN", "rateADMIN"):
        resp = await client.post(
            "/admin/api/auth/totp/confirm",
            json={
                "username": variant,
                "password": "wrong-password-every-time",
                "totp_code": "123456",
            },
        )
        statuses.append(resp.status_code)
    # Five attempts are answered with the canonical 401, the sixth is throttled — proof
    # that casing did not open a fresh per-account window.
    assert statuses[:5] == [401, 401, 401, 401, 401], statuses
    assert statuses[5] == 429, statuses


# --------------------------------------------------------------------------------------
# Finding 11 — plan group ids are validated, not silently coerced
# --------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_f11_plan_group_ids_validation(test_ctx: dict[str, Any]) -> None:
    client: AsyncClient = test_ctx["client"]
    admin_headers, _, _ = await _create_and_login_admin(test_ctx, username="f11_admin")

    for bad in ([99], [], [1, 1, 6], [0], [7, 99]):
        resp = await client.post(
            "/admin/api/plans",
            headers=admin_headers,
            json={
                "code": f"plan_bad_{abs(hash(str(bad))) % 10000}",
                "name_fa": "پلن", "name_en": "Plan", "price_toman": 100000,
                "duration_days": 30, "max_devices": 1, "group_ids": bad,
            },
        )
        assert resp.status_code == 422, f"{bad} -> {resp.status_code} {resp.text}"

    ok = await client.post(
        "/admin/api/plans",
        headers=admin_headers,
        json={
            "code": "plan_f11", "name_fa": "پلن", "name_en": "Plan", "price_toman": 100000,
            "duration_days": 30, "max_devices": 1, "group_ids": [7, 1, 6],
        },
    )
    assert ok.status_code == 201, ok.text
    plan_id = ok.json()["id"]

    async with test_ctx["session_factory"]() as db:
        f11_user = User(email="f11-owner@example.com", status="active")
        db.add(f11_user)
        await db.commit()
        f11_user_id = f11_user.id
    assert ok.json()["group_ids"] == [1, 6, 7]

    upd = await client.put(
        f"/admin/api/plans/{plan_id}",
        headers=admin_headers,
        json={"group_ids": [1, 6]},
    )
    assert upd.status_code == 200, upd.text
    assert upd.json()["group_ids"] == [1, 6]
    assert upd.json()["groups_apply_to"] == "future_orders"

    rejected = await client.put(
        f"/admin/api/plans/{plan_id}", headers=admin_headers, json={"group_ids": [42]}
    )
    assert rejected.status_code == 422

    async with test_ctx["session_factory"]() as db:
        audit = list((await db.scalars(
            select(AuditLog).where(AuditLog.action == "admin.plan_updated")
        )).all())
        assert audit
        assert audit[-1].metadata_json["group_ids_changed"] is True
        # The "future orders only" half of ADR-007, asserted on the row that would have to
        # change if a plan edit ever rewrote live entitlements.
        sold = Subscription(
            user_id=f11_user_id, plan_id=plan_id, kind="paid", status="active",
            max_devices=1, group_ids=[1, 6, 7],
            expires_at=datetime.now(timezone.utc) + timedelta(days=30),
        )
        db.add(sold)
        await db.commit()

    second_edit = await client.put(
        f"/admin/api/plans/{plan_id}", headers=admin_headers, json={"group_ids": [6]}
    )
    assert second_edit.status_code == 200, second_edit.text

    async with test_ctx["session_factory"]() as db:
        kept = await db.get(Subscription, sold.id)
        assert kept is not None and kept.group_ids == [1, 6, 7], (
            "a plan group edit must not rewrite an existing subscription"
        )


# --------------------------------------------------------------------------------------
# Finding 12 — concurrent first sign-ins must not 500 or duplicate rows
# --------------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_f12_concurrent_first_email_logins_converge(test_ctx: dict[str, Any]) -> None:
    """20 simultaneous /auth/email/verify for a brand-new account."""
    client: AsyncClient = test_ctx["client"]
    session_factory = test_ctx["session_factory"]
    await _enable_email_otp(test_ctx)

    email = "race@gmail.com"
    device = "device-race-0001"
    request = await client.post("/v1/auth/email/request", json={"email": email, "device_id": device})
    assert request.status_code == 202
    code = test_ctx["sent_otps"][email]

    async def attempt(index: int) -> tuple[int, Optional[str]]:
        resp = await client.post(
            "/v1/auth/email/verify",
            json={"email": email, "code": code, "device_id": device, "device_label": f"Dev {index}"},
        )
        return resp.status_code, (resp.json().get("access_token") if resp.status_code == 200 else None)

    results = await asyncio.gather(*[attempt(i) for i in range(20)])
    codes = [status_code for status_code, _ in results]
    assert 500 not in codes, codes
    winners = [token for token in codes if token == 200]
    # The OTP is single-use: exactly one session may be issued for it.
    assert len(winners) == 1, codes

    async with session_factory() as db:
        users = list((await db.scalars(select(User).where(User.email == email))).all())
        assert len(users) == 1
        devices = list((await db.scalars(
            select(PanelAccount).where(PanelAccount.user_id == users[0].id)
        )).all())
        assert len(devices) <= 1


@pytest.mark.asyncio
async def test_f12_stale_read_device_insert_recovers(test_ctx: dict[str, Any]) -> None:
    """The loser of an INSERT race must reuse the winner's row instead of erroring.

    Two sessions both believe the device row is missing (the stale read is forced by
    giving each its own session), then both insert the same (user_id, device_id_hash).
    Exactly one row may exist afterwards and no caller may see an exception.
    """
    from app.api.v1.routes import _upsert_device_and_issue_tokens
    from app.models import Device

    session_factory = test_ctx["session_factory"]
    admin_headers, _, _ = await _create_and_login_admin(test_ctx, username="f12c_admin")
    client: AsyncClient = test_ctx["client"]
    created = await client.post(
        "/admin/api/users",
        headers=admin_headers,
        json={"email": "f12c@gmail.com", "days": 30, "max_devices": 3, "include_gaming": True},
    )
    user_id = created.json()["id"]
    integrity = {"verdict": "unattested", "basic_only": True}

    async def attempt(index: int) -> Any:
        async with session_factory() as db:
            user = await db.get(User, user_id)
            return await _upsert_device_and_issue_tokens(
                db=db,
                user=user,
                raw_device_id="device-f12c-shared",
                device_label=f"Clone {index}",
                integrity_result=integrity,
                risk_signals={},
                settings=test_ctx["settings"],
            )

    results = await asyncio.gather(*[attempt(i) for i in range(2)], return_exceptions=True)
    assert not [r for r in results if isinstance(r, Exception)], results
    async with session_factory() as db:
        rows = list((await db.scalars(select(Device).where(Device.user_id == user_id))).all())
        assert len(rows) == 1, "the IntegrityError branch must reuse the winning device row"


@pytest.mark.asyncio
async def test_f12_concurrent_user_insert_converges(test_ctx: dict[str, Any]) -> None:
    """Two sessions creating the same brand-new account must yield exactly one User row."""
    session_factory = test_ctx["session_factory"]
    from app.api.v1.routes import _resolve_or_create_user

    email = "double-insert@gmail.com"
    results = await asyncio.gather(
        *[_resolve_in_session(session_factory, email) for _ in range(6)]
    )
    assert all(isinstance(uid, str) for uid in results), results
    assert len(set(results)) == 1, results
    async with session_factory() as db:
        rows = list((await db.scalars(select(User).where(User.email == email))).all())
        assert len(rows) == 1


async def _resolve_in_session(session_factory: Any, email: str) -> str:
    from app.api.v1.routes import _resolve_or_create_user

    async with session_factory() as db:
        user = await _resolve_or_create_user(db=db, email=email)
        await db.commit()
        return user.id


# --------------------------------------------------------------------------------------
# Migration 0008 — the outbox and the new columns actually exist and are reversible
# --------------------------------------------------------------------------------------


def test_f1_f2_f4_f5_migration_0008_roundtrip(
    tmp_path: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    import sqlite3
    from pathlib import Path

    from alembic import command
    from alembic.config import Config

    backend_dir = Path(__file__).resolve().parents[1]
    db_file = tmp_path / "alembic_0008.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file}")
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    # Pin the throwaway file explicitly: get_settings() is lru_cached, so env.py can keep
    # an already-imported PostgreSQL URL when the whole suite runs in one process.
    cfg.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db_file}")

    command.upgrade(cfg, "head")
    conn = sqlite3.connect(str(db_file))
    try:
        tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        assert "panel_sync_jobs" in tables
        panel_cols = {row[1] for row in conn.execute("PRAGMA table_info(panel_accounts)")}
        assert "generation" in panel_cols
        admin_cols = {row[1] for row in conn.execute("PRAGMA table_info(admin_users)")}
        assert "session_version" in admin_cols
        code_cols = {row[1] for row in conn.execute("PRAGMA table_info(email_codes)")}
        assert "email_hash" in code_cols
        # 'pending' must be an allowed slot status after the constraint was replaced.
        conn.execute(
            "INSERT INTO panel_accounts (id, user_id, slot_index, panel_username, group_ids,"
            " expires_at, status, created_at, updated_at, generation, needs_revoke_retry,"
            " revoke_retry_count) VALUES ('p1','u1',1,'pp_x','[]','2026-01-01','pending',"
            " '2026-01-01','2026-01-01',1,0,0)"
        )
        # …while an invented status is still refused.
        try:
            conn.execute(
                "INSERT INTO panel_accounts (id, user_id, slot_index, panel_username, group_ids,"
                " expires_at, status, created_at, updated_at, generation, needs_revoke_retry,"
                " revoke_retry_count) VALUES ('p2','u1',2,'pp_y','[]','2026-01-01','banana',"
                " '2026-01-01','2026-01-01',1,0,0)"
            )
            raise AssertionError("ck_panel_accounts_status accepted an unknown status")
        except sqlite3.IntegrityError:
            pass
        conn.rollback()
    finally:
        conn.close()

    command.downgrade(cfg, "0007_order_reconcile_terminal")
    conn = sqlite3.connect(str(db_file))
    try:
        tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        assert "panel_sync_jobs" not in tables
        panel_cols = {row[1] for row in conn.execute("PRAGMA table_info(panel_accounts)")}
        assert "generation" not in panel_cols
    finally:
        conn.close()
    command.upgrade(cfg, "head")
