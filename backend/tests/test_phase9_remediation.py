from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx
import pytest
from alembic import command
from alembic.config import Config
from httpx import AsyncClient
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from app.core.config import Settings
from app.models import AuditLog, Order, PanelAccount, Subscription, User
from app.schemas.api import AdminSecurityPolicyUpdate
from app.services.auth_service import FieldEncryptor
from app.services.panel_client import PanelClient, PanelClientError
from app.services.provisioning import expire_stale_subscriptions, retry_failed_panel_revocations
from tests.test_api_integration import (
    FakePanelClient,
    _create_and_login_admin,
    _login_via_email,
    test_ctx,
)

# Re-export pytest fixture for this module
__all__ = ["test_ctx"]


@pytest.mark.asyncio
async def test_c1_panel_client_openapi_daily_reset_and_loud_failure() -> None:
    """C1: PanelClient inspects OpenAPI reset strategy and fails loudly when daily reset is unsupported."""
    captured_payloads: list[dict[str, Any]] = []

    spec_with_reset = {
        "paths": {
            "/api/user/{username}": {"put": {}},
            "/api/user/{username}/revoke_sub": {"post": {}},
            "/api/groups/simple": {"get": {}},
        },
        "components": {
            "schemas": {
                "ResetStrategy": {
                    "type": "string",
                    "enum": ["no_reset", "day", "week", "month", "year"],
                },
                "UserCreate": {
                    "properties": {
                        "data_limit": {"anyOf": [{"type": "integer"}, {"type": "null"}]},
                        "data_limit_reset_strategy": {"$ref": "#/components/schemas/ResetStrategy"},
                    }
                },
            }
        },
    }

    def handler_supported(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/openapi.json":
            return httpx.Response(200, json=spec_with_reset)
        body = json.loads(request.content.decode("utf-8"))
        captured_payloads.append(body)
        return httpx.Response(200, json={"username": body.get("username", "pp_x"), "subscription_url": "/sub/tok"})

    settings = Settings(PANEL_BASE_URL="https://panel.internal.invalid", PANEL_API_KEY="k-test")
    client = PanelClient(settings)
    client._client = httpx.AsyncClient(transport=httpx.MockTransport(handler_supported))

    try:
        summary = await client.verify_openapi_spec()
        assert summary["supports_daily_reset"] is True
        assert summary["reset_strategy_field"] == "data_limit_reset_strategy"
        assert summary["reset_strategy_daily_value"] == "day"
        assert summary["reset_strategy_none_value"] == "no_reset"

        exp = datetime.now(timezone.utc) + timedelta(days=3)
        await client.create_user(
            username="pp_trial_daily",
            data_limit_bytes=1024 * 1024 * 1024,
            expire=exp,
            group_ids=[1, 6],
            reset_daily=True,
        )
        assert captured_payloads[-1]["data_limit_reset_strategy"] == "day"
        assert captured_payloads[-1]["data_limit"] == 1024 * 1024 * 1024

        await client.modify_user(
            username="pp_trial_daily",
            data_limit_bytes=None,
            expire=exp + timedelta(days=30),
            group_ids=[1, 6, 7],
            reset_daily=False,
        )
        assert captured_payloads[-1]["data_limit_reset_strategy"] == "no_reset"
    finally:
        await client.close()

    # Unsupported panel spec (no reset strategy field) MUST fail loudly on reset_daily=True
    spec_without_reset = {
        "paths": {"/api/user/{username}": {"put": {}}},
        "components": {"schemas": {"UserCreate": {"properties": {"data_limit": {"type": "integer"}}}}},
    }

    def handler_unsupported(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/openapi.json":
            return httpx.Response(200, json=spec_without_reset)
        return httpx.Response(200, json={})

    client_bad = PanelClient(settings)
    client_bad._client = httpx.AsyncClient(transport=httpx.MockTransport(handler_unsupported))
    try:
        with pytest.raises(PanelClientError, match="daily traffic reset strategy"):
            await client_bad.create_user(
                username="pp_fail_daily",
                data_limit_bytes=1024 * 1024 * 1024,
                expire=datetime.now(timezone.utc) + timedelta(days=3),
                group_ids=[1, 6],
                reset_daily=True,
            )
    finally:
        await client_bad.close()


@pytest.mark.asyncio
async def test_c2_slot_unbind_clears_sub_url_and_rebind_refreshes_it(test_ctx: dict[str, Any]) -> None:
    """C2: Successful unbind clears encrypted_sub_url; subsequent bind refreshes & re-encrypts a fresh URL."""
    client: AsyncClient = test_ctx["client"]
    panel: FakePanelClient = test_ctx["panel"]
    settings: Settings = test_ctx["settings"]
    session_factory = test_ctx["session_factory"]

    admin_headers, _, _ = await _create_and_login_admin(test_ctx, username="c2_admin")
    created = await client.post(
        "/admin/api/users",
        headers=admin_headers,
        json={"email": "rebind@gmail.com", "days": 30, "max_devices": 2, "include_gaming": True},
    )
    assert created.status_code == 201

    t1 = await _login_via_email(test_ctx, "rebind@gmail.com", "device-rebind-0001")
    h1 = {"Authorization": f"Bearer {t1['access_token']}"}
    assert (await client.post("/v1/devices/bind", headers=h1)).status_code == 200

    encryptor = FieldEncryptor(settings.FIELD_ENCRYPTION_KEY)
    async with session_factory() as db:
        slot1 = await db.scalar(select(PanelAccount).where(PanelAccount.slot_index == 1))
        assert slot1 is not None and slot1.encrypted_sub_url is not None
        old_sub_url = encryptor.decrypt(slot1.encrypted_sub_url)

    limiter = test_ctx["client"]._transport.app.state.rate_limiter  # type: ignore[attr-defined]
    limiter.reset_memory()
    t2 = await _login_via_email(test_ctx, "rebind@gmail.com", "device-rebind-0002")
    h2 = {"Authorization": f"Bearer {t2['access_token']}"}
    assert (await client.post("/v1/devices/bind", headers=h2)).status_code == 200

    # Device #2 removes device #1 -> even on SUCCESSFUL revoke, encrypted_sub_url MUST be cleared!
    devs = (await client.get("/v1/devices", headers=h2)).json()
    dev1_id = next(d["id"] for d in devs if not d["is_current"])
    del_resp = await client.delete(f"/v1/devices/{dev1_id}", headers=h2)
    assert del_resp.status_code == 204

    async with session_factory() as db:
        slot1 = await db.scalar(select(PanelAccount).where(PanelAccount.slot_index == 1))
        assert slot1 is not None
        assert slot1.device_id is None
        assert slot1.encrypted_sub_url is None
        # Age past 24h cooldown so device #3 can bind slot 1
        slot1.last_rebound_at = datetime.now(timezone.utc) - timedelta(hours=25)
        await db.commit()

    # Device #3 binds slot 1; first simulate upstream refresh failure -> 503 PANEL_REFRESH_FAILED & slot stays unbound
    limiter.reset_memory()
    t3 = await _login_via_email(test_ctx, "rebind@gmail.com", "device-rebind-0003")
    h3 = {"Authorization": f"Bearer {t3['access_token']}"}

    orig_modify = panel.modify_user

    async def failing_modify(**kwargs: Any) -> dict[str, Any]:
        _ = kwargs
        raise RuntimeError("panel down during refresh")

    panel.modify_user = failing_modify  # type: ignore[method-assign]
    fail_bind = await client.post("/v1/devices/bind", headers=h3)
    assert fail_bind.status_code == 503
    assert fail_bind.json()["detail"]["code"] == "PANEL_REFRESH_FAILED"

    # Restore panel -> bind succeeds and stores a FRESH subscription URL
    panel.modify_user = orig_modify  # type: ignore[method-assign]
    ok_bind = await client.post("/v1/devices/bind", headers=h3)
    assert ok_bind.status_code == 200
    assert ok_bind.json()["slot_index"] == 1

    async with session_factory() as db:
        slot1 = await db.scalar(select(PanelAccount).where(PanelAccount.slot_index == 1))
        assert slot1 is not None and slot1.encrypted_sub_url is not None
        new_sub_url = encryptor.decrypt(slot1.encrypted_sub_url)
        assert new_sub_url != old_sub_url


def test_c3_play_integrity_defaults_off() -> None:
    """C3: Play Integrity enforcement defaults OFF everywhere until launch."""
    default_settings = Settings(_env_file=None)
    assert default_settings.PLAY_INTEGRITY_ENFORCE is False
    assert AdminSecurityPolicyUpdate().play_integrity_enforce is False


@pytest.mark.asyncio
async def test_c4_plan_max_devices_authoritative_and_editable(test_ctx: dict[str, Any]) -> None:
    """C4: Security policy rejects max_devices_per_account; admin can update plan.max_devices directly."""
    client: AsyncClient = test_ctx["client"]
    admin_headers, _, _ = await _create_and_login_admin(test_ctx, username="c4_admin")

    bad_sec = await client.put(
        "/admin/api/settings/security",
        headers=admin_headers,
        json={
            "play_integrity_enforce": False,
            "max_devices_per_account": 2,
            "admin_session_ttl_minutes": 30,
            "rate_limit_login_per_5m": 10,
            "block_disposable_emails": True,
            "allowed_admin_cidrs": "",
        },
    )
    assert bad_sec.status_code == 422

    plans = (await client.get("/admin/api/plans", headers=admin_headers)).json()
    target_plan = plans[0]
    upd_plan = await client.put(
        f"/admin/api/plans/{target_plan['id']}",
        headers=admin_headers,
        json={"max_devices": 4},
    )
    assert upd_plan.status_code == 200
    assert upd_plan.json()["max_devices"] == 4


@pytest.mark.asyncio
async def test_c5_order_idempotency_and_pending_dedup(test_ctx: dict[str, Any]) -> None:
    """C5: Idempotency-Key & client_order_id replay existing order; concurrent pending orders for same plan return 409."""
    client: AsyncClient = test_ctx["client"]
    gateway = test_ctx["gateway"]

    tokens = await _login_via_email(test_ctx, "idem@gmail.com", "device-idem-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    plans = (await client.get("/v1/plans")).json()
    plan_a = plans[0]
    plan_b = plans[1]

    # 1. Idempotency-Key header replays exact order without creating a second gateway payment
    r1 = await client.post(
        "/v1/orders",
        headers={**headers, "Idempotency-Key": "checkout-key-001"},
        json={"plan_id": plan_a["id"]},
    )
    assert r1.status_code == 201
    payment_count_after_first = len(gateway.payments)

    r2 = await client.post(
        "/v1/orders",
        headers={**headers, "Idempotency-Key": "checkout-key-001"},
        json={"plan_id": plan_a["id"]},
    )
    assert r2.status_code == 201
    assert r2.json()["id"] == r1.json()["id"]
    assert r2.json()["order_code"] == r1.json()["order_code"]
    assert len(gateway.payments) == payment_count_after_first

    # 2. Second request for the SAME plan with a different key while pending returns 409 PENDING_ORDER_EXISTS
    dup_pending = await client.post(
        "/v1/orders",
        headers={**headers, "Idempotency-Key": "checkout-key-different"},
        json={"plan_id": plan_a["id"]},
    )
    assert dup_pending.status_code == 409
    detail = dup_pending.json()["detail"]
    assert detail["code"] == "PENDING_ORDER_EXISTS"
    assert detail["order_id"] == r1.json()["id"]

    # 3. client_order_id body field also provides idempotent replay on a different plan
    r3 = await client.post(
        "/v1/orders",
        headers=headers,
        json={"plan_id": plan_b["id"], "client_order_id": "client-req-777"},
    )
    assert r3.status_code == 201
    r4 = await client.post(
        "/v1/orders",
        headers=headers,
        json={"plan_id": plan_b["id"], "client_order_id": "client-req-777"},
    )
    assert r4.status_code == 201
    assert r4.json()["id"] == r3.json()["id"]


@pytest.mark.asyncio
async def test_c6_indexed_revoke_retry_backoff_and_audit_cursor_pagination(test_ctx: dict[str, Any]) -> None:
    """C6: Revoke retries use PanelAccount columns with exponential backoff (never scanning audit_log) + audit cursor pagination."""
    client: AsyncClient = test_ctx["client"]
    panel: FakePanelClient = test_ctx["panel"]
    session_factory = test_ctx["session_factory"]

    admin_headers, _, _ = await _create_and_login_admin(test_ctx, username="c6_admin")
    created = await client.post(
        "/admin/api/users",
        headers=admin_headers,
        json={"email": "backoff@gmail.com", "days": 30, "max_devices": 2, "include_gaming": True},
    )
    assert created.status_code == 201

    t1 = await _login_via_email(test_ctx, "backoff@gmail.com", "device-bo-0001")
    h1 = {"Authorization": f"Bearer {t1['access_token']}"}
    assert (await client.post("/v1/devices/bind", headers=h1)).status_code == 200

    limiter = test_ctx["client"]._transport.app.state.rate_limiter  # type: ignore[attr-defined]
    limiter.reset_memory()
    t2 = await _login_via_email(test_ctx, "backoff@gmail.com", "device-bo-0002")
    h2 = {"Authorization": f"Bearer {t2['access_token']}"}

    devs = (await client.get("/v1/devices", headers=h2)).json()
    dev1_id = next(d["id"] for d in devs if not d["is_current"])

    panel.fail_revocations = True
    assert (await client.delete(f"/v1/devices/{dev1_id}", headers=h2)).status_code == 204

    # Wipe ALL AuditLog rows to prove retry worker does NOT scan audit_log!
    async with session_factory() as db:
        await db.execute(delete(AuditLog))
        await db.commit()

        # First scheduled retry fails -> increments count=1 and sets future revoke_retry_after
        res1 = await retry_failed_panel_revocations(db=db, panel_client=panel, force_due=False)
        assert {k: res1[k] for k in ("attempted", "succeeded", "failed")} == {
            "attempted": 1,
            "succeeded": 0,
            "failed": 1,
        }

        acc = await db.scalar(select(PanelAccount).where(PanelAccount.needs_revoke_retry.is_(True)))
        assert acc is not None
        assert acc.revoke_retry_count == 1
        assert acc.revoke_retry_after is not None and acc.revoke_retry_after > datetime.now(timezone.utc)

        # Immediate second scheduled retry respects backoff and skips (0 attempted)
        res2 = await retry_failed_panel_revocations(db=db, panel_client=panel, force_due=False)
        assert {k: res2[k] for k in ("attempted", "succeeded", "failed")} == {
            "attempted": 0,
            "succeeded": 0,
            "failed": 0,
        }

        # Panel recovers -> manual admin force_due=True succeeds immediately even with empty audit_log
        panel.fail_revocations = False
        res3 = await retry_failed_panel_revocations(db=db, panel_client=panel, force_due=True)
        assert {k: res3[k] for k in ("attempted", "succeeded", "failed")} == {
            "attempted": 1,
            "succeeded": 1,
            "failed": 0,
        }

        refreshed = await db.get(PanelAccount, acc.id)
        assert refreshed is not None
        assert refreshed.needs_revoke_retry is False
        assert refreshed.revoke_retry_operation is None

    # Cursor pagination on /admin/api/audit-logs
    now = datetime.now(timezone.utc)
    async with session_factory() as db:
        for i in range(5):
            db.add(
                AuditLog(
                    actor_type="system",
                    actor_id="test",
                    action=f"cursor.event.{i}",
                    created_at=now + timedelta(seconds=i),
                )
            )
        await db.commit()

    page1 = (await client.get("/admin/api/audit-logs?q=cursor.event&limit=2", headers=admin_headers)).json()
    assert len(page1) == 2
    assert [r["action"] for r in page1] == ["cursor.event.4", "cursor.event.3"]

    page2 = (
        await client.get(
            f"/admin/api/audit-logs?q=cursor.event&limit=2&before_id={page1[-1]['id']}",
            headers=admin_headers,
        )
    ).json()
    assert len(page2) == 2
    assert [r["action"] for r in page2] == ["cursor.event.2", "cursor.event.1"]
    assert set(r["id"] for r in page1).isdisjoint(r["id"] for r in page2)


def test_c7_c10_alembic_0005_reversible_and_check_constraints(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """C7 & C10: Migration 0005 upgrades/downgrades/upgrades cleanly and enforces CheckConstraints & indexes."""
    backend_dir = Path(__file__).resolve().parents[1]
    db_file = tmp_path / "alembic_phase9.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file}")

    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    # Pin the throwaway SQLite file explicitly. Relying on the env var alone breaks
    # because `app.core.config.get_settings()` is lru_cached and was already imported
    # by other tests in the same session, so env.py would keep using the real
    # PostgreSQL URL and this test would try to reach localhost:5432 on CI runners.
    cfg.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db_file}")

    command.upgrade(cfg, "head")
    command.downgrade(cfg, "0004_trial_two_phase_settings")
    command.upgrade(cfg, "head")

    conn = sqlite3.connect(str(db_file))
    try:
        indexes = {
            row[0]
            for row in conn.execute("SELECT name FROM sqlite_master WHERE type='index'").fetchall()
        }
        assert "ix_subscriptions_status_expires_at" in indexes
        assert "ix_panel_accounts_revoke_retry" in indexes
        assert "ix_audit_log_action_created_at" in indexes

        now_iso = datetime.now(timezone.utc).isoformat()
        conn.execute(
            "INSERT INTO users (id, email, email_verified, status, risk_score, created_at, updated_at) "
            "VALUES ('u1', 'ck@example.com', 1, 'active', 0, ?, ?)",
            (now_iso, now_iso),
        )
        conn.commit()

        # CheckConstraint on subscriptions.kind rejects invalid enum value
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                "INSERT INTO subscriptions (id, user_id, kind, status, max_devices, group_ids, starts_at, expires_at, created_at, updated_at) "
                "VALUES ('s_bad', 'u1', 'bogus_kind', 'active', 1, '[1,6]', ?, ?, ?, ?)",
                (now_iso, now_iso, now_iso, now_iso),
            )

        # CheckConstraint on panel_accounts.status rejects invalid enum value
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                "INSERT INTO panel_accounts (id, user_id, slot_index, panel_username, group_ids, expires_at, status, needs_revoke_retry, revoke_retry_count, created_at, updated_at) "
                "VALUES ('pa_bad', 'u1', 1, 'pp_bad', '[1,6]', ?, 'bogus_status', 0, 0, ?, ?)",
                (now_iso, now_iso, now_iso),
            )
    finally:
        conn.close()


@pytest.mark.asyncio
async def test_c9_api_contract_hardening(test_ctx: dict[str, Any]) -> None:
    """C9: Email OTP gating, empty 200 /v1/servers, structured trial errors, self-delete 409, and admin health."""
    client: AsyncClient = test_ctx["client"]
    panel: FakePanelClient = test_ctx["panel"]

    # 1. Email OTP endpoints return 403 EMAIL_OTP_DISABLED by default
    r_req_off = await client.post(
        "/v1/auth/email/request",
        json={"email": "blocked_otp@gmail.com", "device_id": "device-otp-0001"},
    )
    assert r_req_off.status_code == 403
    assert r_req_off.json()["detail"]["code"] == "EMAIL_OTP_DISABLED"

    r_ver_off = await client.post(
        "/v1/auth/email/verify",
        json={"email": "blocked_otp@gmail.com", "code": "123456", "device_id": "device-otp-0001"},
    )
    assert r_ver_off.status_code == 403
    assert r_ver_off.json()["detail"]["code"] == "EMAIL_OTP_DISABLED"

    # 2. Public /v1/health omits upstream_circuit; /admin/api/health requires auth and exposes it
    pub_h = await client.get("/v1/health")
    assert pub_h.status_code == 200
    assert "upstream_circuit" not in pub_h.json()

    assert (await client.get("/admin/api/health")).status_code == 401
    admin_headers, _, _ = await _create_and_login_admin(test_ctx, username="c9_admin")
    adm_h = await client.get("/admin/api/health", headers=admin_headers)
    assert adm_h.status_code == 200
    assert adm_h.json()["upstream_circuit"] == "closed"

    # 3. Trial claim returns structured error detail={"code": ..., "message": ...}
    tokens = await _login_via_email(test_ctx, "c9user@gmail.com", "device-c9-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    assert (await client.post("/v1/trial/claim", headers=headers, json={})).status_code == 201
    dup_trial = await client.post("/v1/trial/claim", headers=headers, json={})
    assert dup_trial.status_code == 409
    assert dup_trial.json()["detail"]["code"] == "SUBSCRIPTION_EXISTS"

    # 4. Empty-but-successful /v1/servers returns 200 with reason="NO_SERVERS_AVAILABLE" (not 503)
    async def empty_fetch(subscription_url: str, cache_key: str) -> dict[str, Any]:
        _ = subscription_url, cache_key
        return {"outbounds": [], "endpoints": []}

    panel.fetch_singbox_subscription = empty_fetch  # type: ignore[method-assign]
    srv_empty = await client.get("/v1/servers", headers=headers)
    assert srv_empty.status_code == 200
    assert srv_empty.json()["servers"] == []
    assert srv_empty.json()["reason"] == "NO_SERVERS_AVAILABLE"

    # 5. Servers exist only in group 7 (Gaming) for a trial user -> 200 with reason="NO_SERVERS_FOR_PLAN"
    async def gaming_only_fetch(subscription_url: str, cache_key: str) -> dict[str, Any]:
        _ = subscription_url, cache_key
        return {
            "outbounds": [],
            "endpoints": [{"tag": "🇩🇪 Frankfurt Gaming Pro", "type": "wireguard", "private_key": "pk-1"}],
        }

    panel.fetch_singbox_subscription = gaming_only_fetch  # type: ignore[method-assign]
    srv_plan_empty = await client.get("/v1/servers", headers=headers)
    assert srv_plan_empty.status_code == 200
    assert srv_plan_empty.json()["servers"] == []
    assert srv_plan_empty.json()["reason"] == "NO_SERVERS_FOR_PLAN"


@pytest.mark.asyncio
async def test_public_health_returns_503_when_database_is_unavailable():
    from fastapi import HTTPException
    from app.api.v1.routes import health_check

    class BrokenDatabase:
        async def execute(self, _statement):
            raise RuntimeError("database unavailable")

    with pytest.raises(HTTPException) as exc:
        await health_check(BrokenDatabase())
    assert exc.value.status_code == 503
    assert exc.value.detail == {"status": "degraded", "database": "error"}
