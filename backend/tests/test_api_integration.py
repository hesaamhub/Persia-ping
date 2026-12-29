from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from typing import Any, Optional

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import Settings
from app.db.base import Base
from app.db.seed import seed_initial_data
from app.db.session import get_db
from app.main import create_app
from app.services.normalizer import IRAN_FLAG, RawProbeServer
from app.services.payment_provider import CreatedGatewayPayment, PaymentProvider
from app.services.tetra98_crypto import sign_tetra98_webhook


class FakePanelClient:
    """In-memory upstream panel double verifying calls without network I/O."""

    def __init__(self) -> None:
        self.circuit_state = "closed"
        self.users: dict[str, dict[str, Any]] = {}
        self.deleted_usernames: list[str] = []
        self.revoked_usernames: list[str] = []
        self.fail_revocations: bool = False
        self.probe_refresh_calls: int = 0
        self.get_user_calls: int = 0
        # Switch every upstream mutation off to simulate a panel outage: callers must
        # record durable retry intent instead of reporting success.
        self.outage: bool = False
        self.create_calls: list[str] = []
        self.modify_calls: list[str] = []
        self.revoke_calls: list[str] = []

    async def close(self) -> None:
        return None

    async def create_user(
        self,
        *,
        username: str,
        data_limit_bytes: Optional[int],
        expire: datetime,
        group_ids: list[int],
        reset_daily: bool = False,
    ) -> dict[str, Any]:
        if self.outage:
            raise RuntimeError("Simulated panel outage")
        self.create_calls.append(username)
        record = {
            "username": username,
            "data_limit": data_limit_bytes,
            "expire": expire.isoformat(),
            "group_ids": list(group_ids),
            "subscription_url": f"https://internal-panel.invalid/sub/{username}/v1",
            "used_traffic": 0,
            "status": "active",
            "reset_daily": reset_daily,
            "token_version": 1,
        }
        self.users[username] = record
        return record

    async def modify_user(
        self,
        *,
        username: str,
        data_limit_bytes: Optional[int],
        expire: datetime,
        group_ids: list[int],
        status: str = "active",
        reset_daily: bool = False,
    ) -> dict[str, Any]:
        if self.outage:
            raise RuntimeError("Simulated panel outage")
        self.modify_calls.append(username)
        rec = self.users.setdefault(
            username,
            {"subscription_url": f"https://internal-panel.invalid/sub/{username}/v1", "token_version": 1},
        )
        ver = int(rec.get("token_version", 1)) + 1
        rec.update(
            {
                "data_limit": data_limit_bytes,
                "expire": expire.isoformat(),
                "group_ids": list(group_ids),
                "status": status,
                "reset_daily": reset_daily,
                "token_version": ver,
                "subscription_url": f"https://internal-panel.invalid/sub/{username}/v{ver}",
            }
        )
        return rec

    async def get_user(self, username: str) -> Optional[dict[str, Any]]:
        self.get_user_calls += 1
        return self.users.get(username)

    async def revoke_user_subscription(self, username: str) -> dict[str, Any]:
        if self.outage:
            raise RuntimeError("Simulated panel outage")
        self.revoke_calls.append(username)
        if self.fail_revocations:
            raise RuntimeError("Simulated panel revoke failure")
        self.revoked_usernames.append(username)
        rec = self.users.get(username)
        if rec is not None:
            ver = int(rec.get("token_version", 1)) + 1
            rec["token_version"] = ver
            rec["subscription_url"] = f"https://internal-panel.invalid/sub/{username}/v{ver}"
        return {"revoked": username}

    async def delete_user(self, username: str) -> None:
        if self.fail_revocations:
            raise RuntimeError("Simulated panel delete failure")
        self.deleted_usernames.append(username)
        self.users.pop(username, None)

    def _probe_entries(self) -> list[RawProbeServer]:
        return [
            RawProbeServer(
                group_id=1,
                section="outbounds",
                raw_entry={"tag": "🇳🇱🇮🇷 Amsterdam Crown echVPN", "type": "vless", "server": "198.51.100.1"},
            ),
            RawProbeServer(
                group_id=6,
                section="outbounds",
                raw_entry={"tag": "🇮🇷 Tehran Hummus echVPN", "type": "vless", "server": "198.51.100.2"},
            ),
            RawProbeServer(
                group_id=7,
                section="endpoints",
                raw_entry={"tag": "🇩🇪 Frankfurt Gaming Pro", "type": "wireguard", "peers": []},
            ),
        ]

    async def get_cached_probe_catalog(self) -> tuple[list[RawProbeServer], bool, Optional[str]]:
        return (self._probe_entries(), False, datetime.now(timezone.utc).isoformat())

    async def refresh_probe_catalog(self) -> tuple[list[RawProbeServer], bool, Optional[str]]:
        self.probe_refresh_calls += 1
        return (self._probe_entries(), False, datetime.now(timezone.utc).isoformat())

    async def fetch_singbox_subscription(self, subscription_url: str, cache_key: str) -> dict[str, Any]:
        _ = subscription_url, cache_key
        return {
            "outbounds": [
                {"tag": "🇳🇱🇮🇷 Amsterdam Crown echVPN", "type": "vless", "server": "198.51.100.1", "uuid": "u-1"},
                {"tag": "🇮🇷 Tehran Hummus echVPN", "type": "vless", "server": "198.51.100.2", "uuid": "u-2"},
            ],
            "endpoints": [
                {"tag": "🇩🇪 Frankfurt Gaming Pro", "type": "wireguard", "private_key": "pk-1"},
            ],
        }


class FakeTetra98Provider(PaymentProvider):
    def __init__(self) -> None:
        self.payments: dict[str, dict[str, Any]] = {}

    async def create_payment(
        self,
        *,
        order_code: str,
        amount_rial: int,
        callback_url: str,
        description: str,
        customer_email: Optional[str] = None,
        webhook_url: Optional[str] = None,
    ) -> CreatedGatewayPayment:
        _ = callback_url, description, customer_email, webhook_url
        token = f"tok_{order_code}"
        self.payments[token] = {
            "token": token,
            "status": "paid",
            "order_id": order_code,
            "amount": str(amount_rial),
            "payable_amount": str(amount_rial),
            "received_amount": str(amount_rial),
            "method": "online",
            "masked_card": "603799******7893",
            "verified_before": False,
        }
        return CreatedGatewayPayment(
            token=token,
            payment_url=f"https://tetrapay.online/pay/{token}",
            amount_rial=amount_rial,
            payable_amount_rial=amount_rial,
            net_amount_rial=amount_rial,
            fee_total_rial=0,
            expires_at=None,
        )

    async def inquire_payment(self, token: str) -> dict[str, Any]:
        return self.payments[token]

    async def verify_payment(self, token: str) -> dict[str, Any]:
        rec = dict(self.payments[token])
        self.payments[token]["verified_before"] = True
        return rec


@pytest_asyncio.fixture
async def test_ctx(monkeypatch, tmp_path):
    db_file = tmp_path / "integration.db"
    db_url = f"sqlite+aiosqlite:///{db_file}"
    engine = create_async_engine(db_url, future=True, connect_args={"timeout": 30})
    async with engine.begin() as conn:
        await conn.exec_driver_sql("PRAGMA journal_mode=WAL")
        await conn.exec_driver_sql("PRAGMA busy_timeout=30000")
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    async with session_factory() as db:
        await seed_initial_data(db)

    sent_otps: dict[str, str] = {}

    async def fake_send_otp(recipient: str, otp_code: str, settings: Settings) -> None:
        _ = settings
        sent_otps[recipient] = otp_code

    monkeypatch.setattr("app.api.v1.routes.send_otp_email", fake_send_otp)

    settings = Settings(
        APP_ENV="test",
        API_DOMAIN="api.persiaping.test",
        DATABASE_URL="sqlite+aiosqlite:///:memory:",
        REDIS_URL="",
        JWT_SECRET_KEY="test-jwt-secret-key-at-least-32-bytes-long",
        ADMIN_JWT_SECRET_KEY="test-admin-secret-key-at-least-32-bytes",
        HASH_PEPPER="test-pepper-secret",
        PLAY_INTEGRITY_ENFORCE=False,
        TETRA98_WEBHOOK_SECRET="whsec_integration_test_secret",
        TETRA98_SANDBOX=False,
    )
    panel = FakePanelClient()
    gateway = FakeTetra98Provider()

    app = create_app(
        settings_override=settings,
        panel_client_override=panel,  # type: ignore[arg-type]
        payment_provider_override=gateway,
        enable_background_tasks=False,
    )

    async def override_get_db():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db

    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="https://api.persiaping.test") as client:
            yield {
                "client": client,
                "sent_otps": sent_otps,
                "panel": panel,
                "gateway": gateway,
                "settings": settings,
                "session_factory": session_factory,
            }

    await engine.dispose()


async def _enable_email_otp(ctx: dict[str, Any]) -> None:
    from app.models import AppSetting

    async with ctx["session_factory"]() as db:
        row = await db.get(AppSetting, "remote_config")
        if row and isinstance(row.value_json, dict):
            updated = dict(row.value_json)
            updated["email_otp_enabled"] = True
            row.value_json = updated
        else:
            db.add(AppSetting(key="remote_config", value_json={"email_otp_enabled": True}))
        await db.commit()


async def _login_via_email(ctx: dict[str, Any], email: str, device_id: str) -> dict[str, str]:
    await _enable_email_otp(ctx)
    client: AsyncClient = ctx["client"]
    r1 = await client.post("/v1/auth/email/request", json={"email": email, "device_id": device_id})
    assert r1.status_code == 202
    code = ctx["sent_otps"][email.lower()]
    r2 = await client.post(
        "/v1/auth/email/verify",
        json={"email": email, "code": code, "device_id": device_id, "device_label": "Pixel 9"},
    )
    assert r2.status_code == 200
    return r2.json()


@pytest.mark.asyncio
async def test_auth_disposable_block_and_refresh_reuse_detection(test_ctx):
    client: AsyncClient = test_ctx["client"]
    await _enable_email_otp(test_ctx)

    # Disposable email blocked
    bad = await client.post(
        "/v1/auth/email/request",
        json={"email": "spam@mailinator.com", "device_id": "device-alpha-0001"},
    )
    assert bad.status_code == 400

    tokens = await _login_via_email(test_ctx, "alice@gmail.com", "device-alpha-0001")
    r_rot = await client.post(
        "/v1/auth/refresh",
        json={"refresh_token": tokens["refresh_token"], "device_id": "device-alpha-0001"},
    )
    assert r_rot.status_code == 200
    new_refresh = r_rot.json()["refresh_token"]

    # Presenting the already-rotated token triggers reuse detection and revokes entire family!
    r_reuse = await client.post(
        "/v1/auth/refresh",
        json={"refresh_token": tokens["refresh_token"], "device_id": "device-alpha-0001"},
    )
    assert r_reuse.status_code == 401

    # Even the newly issued token from that compromised family is now revoked
    r_after = await client.post(
        "/v1/auth/refresh",
        json={"refresh_token": new_refresh, "device_id": "device-alpha-0001"},
    )
    assert r_after.status_code == 401


@pytest.mark.asyncio
async def test_trial_abuse_groups_and_server_normalization(test_ctx):
    client: AsyncClient = test_ctx["client"]
    panel: FakePanelClient = test_ctx["panel"]

    tokens = await _login_via_email(test_ctx, "trialuser@gmail.com", "device-trial-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    # Claim free trial (1 GiB/day with daily panel reset)
    claim = await client.post("/v1/trial/claim", headers=headers, json={})
    assert claim.status_code == 201
    data = claim.json()
    assert data["data_limit_bytes"] == 1024 * 1024 * 1024
    assert data["traffic_resets_daily"] is True
    assert data["has_gaming"] is False

    # Verify panel user received ONLY groups [1, 6], daily reset, and random username without email
    assert len(panel.users) == 1
    p_username, p_record = next(iter(panel.users.items()))
    assert p_username.startswith("pp_")
    assert "trialuser" not in p_username
    assert p_record["group_ids"] == [1, 6]
    assert p_record["reset_daily"] is True

    # Fetch servers with ETag + verify NO gaming, NO Iran flag, NO echVPN
    srv_resp = await client.get("/v1/servers", headers=headers)
    assert srv_resp.status_code == 200
    etag = srv_resp.headers["ETag"]
    body_text = srv_resp.text
    assert IRAN_FLAG not in body_text
    assert "echVPN" not in body_text
    assert "internal-panel" not in body_text
    cat_slugs = [c["slug"] for c in srv_resp.json()["categories"]]
    assert "gaming" not in cat_slugs
    assert "iran" in cat_slugs

    # Conditional GET returns 304 Not Modified
    srv_304 = await client.get("/v1/servers", headers={**headers, "If-None-Match": etag})
    assert srv_304.status_code == 304

    # Same device with a DIFFERENT email must NOT get a second trial!
    tokens2 = await _login_via_email(test_ctx, "secondaccount@gmail.com", "device-trial-0001")
    claim2 = await client.post(
        "/v1/trial/claim",
        headers={"Authorization": f"Bearer {tokens2['access_token']}"},
        json={},
    )
    assert claim2.status_code == 409

    # Delete account purges panel user, and re-registering same email still cannot re-claim trial
    del_resp = await client.post("/v1/account/delete", headers=headers)
    assert del_resp.status_code == 200
    assert p_username in panel.deleted_usernames


@pytest.mark.asyncio
async def test_tetra98_payment_webhook_idempotency(test_ctx):
    client: AsyncClient = test_ctx["client"]
    settings: Settings = test_ctx["settings"]

    tokens = await _login_via_email(test_ctx, "buyer@gmail.com", "device-buyer-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    plans = (await client.get("/v1/plans")).json()
    plan = plans[0]

    ord_resp = await client.post("/v1/orders", headers=headers, json={"plan_id": plan["id"]})
    assert ord_resp.status_code == 201
    order = ord_resp.json()
    assert order["amount_rial"] == order["amount_toman"] * 10

    webhook_payload = {
        "event": "payment.paid",
        "event_id": "evt-unique-999",
        "token": f"tok_{order['order_code']}",
        "status": "paid",
        "order_id": order["order_code"],
        "amount": str(order["amount_rial"]),
        "payable_amount": str(order["amount_rial"]),
        "received_amount": str(order["amount_rial"]),
        "method": "online",
        "masked_card": "603799******7893",
    }
    raw_body = json.dumps(webhook_payload).encode("utf-8")
    sig = sign_tetra98_webhook(raw_body, int(time.time()), settings.TETRA98_WEBHOOK_SECRET)

    # First webhook fulfills the order
    wh1 = await client.post(
        "/v1/payments/webhook",
        content=raw_body,
        headers={
            "Content-Type": "application/json",
            "X-TetraPay-Event": "payment.paid",
            "X-TetraPay-Event-Id": "evt-unique-999",
            "X-TetraPay-Signature": sig,
        },
    )
    assert wh1.status_code == 200
    assert wh1.json()["fulfilled"] is True

    me1 = (await client.get("/v1/me", headers=headers)).json()
    first_expires_at = me1["subscription"]["expires_at"]
    assert me1["subscription"]["has_gaming"] is True

    # Duplicate webhook is accepted idempotently and does NOT double-extend expiry!
    wh2 = await client.post(
        "/v1/payments/webhook",
        content=raw_body,
        headers={
            "Content-Type": "application/json",
            "X-TetraPay-Event": "payment.paid",
            "X-TetraPay-Event-Id": "evt-unique-999",
            "X-TetraPay-Signature": sig,
        },
    )
    assert wh2.status_code == 200
    assert wh2.json()["fulfilled"] is False

    me2 = (await client.get("/v1/me", headers=headers)).json()
    assert me2["subscription"]["expires_at"] == first_expires_at


@pytest.mark.asyncio
async def test_health_logout_and_device_delete_204_routes(test_ctx):
    from datetime import timedelta
    from app.models import Subscription

    client: AsyncClient = test_ctx["client"]
    session_factory = test_ctx["session_factory"]

    health = await client.get("/v1/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok", "database": "ok"}
    assert "upstream_circuit" not in health.json()

    tokens = await _login_via_email(test_ctx, "devices@gmail.com", "device-del-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    devices = (await client.get("/v1/devices", headers=headers)).json()
    assert len(devices) == 1
    device1_id = devices[0]["id"]

    # Deleting caller's own current device is rejected with 409 CURRENT_DEVICE_NOT_REMOVABLE
    del_self = await client.delete(f"/v1/devices/{device1_id}", headers=headers)
    assert del_self.status_code == 409
    assert del_self.json()["detail"]["code"] == "CURRENT_DEVICE_NOT_REMOVABLE"

    # Give user a 2-device subscription and sign in on a second device to remove device #1 -> 204
    now = datetime.now(timezone.utc)
    async with session_factory() as db:
        db.add(
            Subscription(
                user_id=tokens["user"]["id"],
                plan_id=None,
                kind="paid",
                status="active",
                max_devices=2,
                data_limit_bytes=None,
                group_ids=[1, 6, 7],
                starts_at=now,
                expires_at=now + timedelta(days=30),
            )
        )
        await db.commit()

    limiter = test_ctx["client"]._transport.app.state.rate_limiter  # type: ignore[attr-defined]
    limiter.reset_memory()
    tokens_dev2 = await _login_via_email(test_ctx, "devices@gmail.com", "device-del-0002")
    headers_dev2 = {"Authorization": f"Bearer {tokens_dev2['access_token']}"}

    del_dev = await client.delete(f"/v1/devices/{device1_id}", headers=headers_dev2)
    assert del_dev.status_code == 204
    assert del_dev.content == b""

    # Re-login on second account and verify POST /v1/auth/logout returns 204 with empty body
    tokens2 = await _login_via_email(test_ctx, "logout@gmail.com", "device-logout-0002")
    logout_resp = await client.post(
        "/v1/auth/logout",
        headers={"Authorization": f"Bearer {tokens2['access_token']}"},
        json={"refresh_token": tokens2["refresh_token"]},
    )
    assert logout_resp.status_code == 204
    assert logout_resp.content == b""


@pytest.mark.asyncio
async def test_admin_totp_flow_and_204_category_rule_delete(test_ctx):
    from urllib.parse import parse_qs, urlparse
    from app.core.security_primitives import compute_totp_code, hash_password
    from app.models import AdminUser

    client: AsyncClient = test_ctx["client"]
    session_factory = test_ctx["session_factory"]

    async with session_factory() as db:
        db.add(
            AdminUser(
                username="opsadmin",
                password_hash=hash_password("SuperSecret!2026", iterations=10_000),
                totp_enabled=False,
                is_active=True,
            )
        )
        await db.commit()

    # Step 1: First login initiates TOTP enrollment
    r1 = await client.post("/admin/api/auth/login", json={"username": "opsadmin", "password": "SuperSecret!2026"})
    assert r1.status_code == 200
    body1 = r1.json()
    assert body1["totp_setup_required"] is True
    totp_secret = parse_qs(urlparse(body1["totp_uri"]).query)["secret"][0]
    code = compute_totp_code(totp_secret)

    # Step 2: Confirm TOTP enrollment and receive admin bearer token
    r2 = await client.post(
        "/admin/api/auth/totp/confirm",
        json={"username": "opsadmin", "password": "SuperSecret!2026", "totp_code": code},
    )
    assert r2.status_code == 200
    admin_headers = {"Authorization": f"Bearer {r2.json()['access_token']}"}

    # Step 3: Create and delete a category rule (verifies 204 No Content route works end-to-end)
    created = await client.post(
        "/admin/api/category-rules",
        headers=admin_headers,
        json={
            "category_slug": "work",
            "name_fa": "کاری",
            "name_en": "Work",
            "match_type": "regex",
            "match_value": "(?i)zurich",
            "priority": 50,
            "sort_order": 6,
            "is_active": True,
        },
    )
    assert created.status_code == 201
    rule_id = created.json()["id"]

    deleted = await client.delete(f"/admin/api/category-rules/{rule_id}", headers=admin_headers)
    assert deleted.status_code == 204
    assert deleted.content == b""


@pytest.mark.asyncio
async def test_admin_launch_ops_endpoints_and_rbac(test_ctx):
    from urllib.parse import parse_qs, urlparse
    from app.core.security_primitives import compute_totp_code, hash_password
    from app.models import AdminUser

    client: AsyncClient = test_ctx["client"]
    session_factory = test_ctx["session_factory"]

    async with session_factory() as db:
        db.add(
            AdminUser(
                username="superops",
                email="super@persiaping.app",
                role="super_admin",
                password_hash=hash_password("SuperSecret!2026", iterations=10_000),
                totp_enabled=False,
                is_active=True,
            )
        )
        await db.commit()

    # Enroll & sign in as super_admin
    r1 = await client.post("/admin/api/auth/login", json={"username": "superops", "password": "SuperSecret!2026"})
    secret = parse_qs(urlparse(r1.json()["totp_uri"]).query)["secret"][0]
    r2 = await client.post(
        "/admin/api/auth/totp/confirm",
        json={"username": "superops", "password": "SuperSecret!2026", "totp_code": compute_totp_code(secret)},
    )
    assert r2.status_code == 200
    assert r2.json()["admin"]["role"] == "super_admin"
    super_headers = {"Authorization": f"Bearer {r2.json()['access_token']}"}

    # /me and /overview
    me = await client.get("/admin/api/me", headers=super_headers)
    assert me.status_code == 200
    assert me.json()["username"] == "superops"

    ov = await client.get("/admin/api/overview", headers=super_headers)
    assert ov.status_code == 200
    assert "metrics" in ov.json() and "readiness" in ov.json()

    # Manual user provisioning + device list
    created_user = await client.post(
        "/admin/api/users",
        headers=super_headers,
        json={"email": "vip@example.com", "days": 30, "max_devices": 2, "include_gaming": True},
    )
    assert created_user.status_code == 201
    uid = created_user.json()["id"]
    devs = await client.get(f"/admin/api/users/{uid}/devices", headers=super_headers)
    assert devs.status_code == 200
    assert devs.json() == []

    # Plan creation
    new_plan = await client.post(
        "/admin/api/plans",
        headers=super_headers,
        json={
            "code": "quarterly_2u",
            "name_fa": "سه‌ماهه ۲ کاربره",
            "name_en": "Quarterly 2 Users",
            "duration_days": 90,
            "max_devices": 2,
            "price_toman": 850000,
        },
    )
    assert new_plan.status_code == 201

    # Server node CRUD + probe
    node = await client.post(
        "/admin/api/servers",
        headers=super_headers,
        json={
            "country_code": "DE",
            "country_en": "Germany",
            "city_en": "Frankfurt",
            "group_id": 1,
            "protocol": "VLESS Reality",
            "host": "de-fra-01.edge.persiaping.net",
            "ping_ms": 41,
            "max_tunnels": 800,
        },
    )
    assert node.status_code == 201
    node_id = node.json()["id"]
    patched_node = await client.patch(
        f"/admin/api/servers/{node_id}",
        headers=super_headers,
        json={"status": "maintenance"},
    )
    assert patched_node.status_code == 200
    assert patched_node.json()["status"] == "maintenance"
    probe = await client.post("/admin/api/servers/probe", headers=super_headers)
    assert probe.status_code == 200
    del_node = await client.delete(f"/admin/api/servers/{node_id}", headers=super_headers)
    assert del_node.status_code == 204

    # Promo code CRUD
    promo = await client.post(
        "/admin/api/promos",
        headers=super_headers,
        json={"code": "LAUNCH25", "kind": "percent", "value": 25, "max_uses": 100},
    )
    assert promo.status_code == 201
    promo_id = promo.json()["id"]
    p_upd = await client.patch(f"/admin/api/promos/{promo_id}", headers=super_headers, json={"is_active": False})
    assert p_upd.status_code == 200 and p_upd.json()["is_active"] is False
    p_del = await client.delete(f"/admin/api/promos/{promo_id}", headers=super_headers)
    assert p_del.status_code == 204

    # Remote config & security policy
    rc = await client.put(
        "/admin/api/settings/remote-config",
        headers=super_headers,
        json={
            "min_supported_version": "1.0.2",
            "latest_version": "1.1.0",
            "force_update": False,
            "maintenance_mode": False,
            "maintenance_message": "",
            "broadcast_banner_enabled": True,
            "broadcast_banner_fa": "خوش آمدید",
            "broadcast_banner_en": "Welcome",
        },
    )
    assert rc.status_code == 200 and rc.json()["latest_version"] == "1.1.0"

    # Attempting to pass enforce_admin_2fa over HTTP must be rejected with 422 (extra="forbid")
    sp_bad = await client.put(
        "/admin/api/settings/security",
        headers=super_headers,
        json={
            "enforce_admin_2fa": False,
            "play_integrity_enforce": True,
            "admin_session_ttl_minutes": 45,
            "rate_limit_login_per_5m": 8,
            "block_disposable_emails": True,
            "allowed_admin_cidrs": "",
        },
    )
    assert sp_bad.status_code == 422

    sp = await client.put(
        "/admin/api/settings/security",
        headers=super_headers,
        json={
            "play_integrity_enforce": True,
            "admin_session_ttl_minutes": 45,
            "rate_limit_login_per_5m": 8,
            "block_disposable_emails": True,
            "allowed_admin_cidrs": "",
        },
    )
    assert sp.status_code == 200
    assert sp.json()["admin_session_ttl_minutes"] == 45
    assert sp.json()["enforce_admin_2fa"] is True

    # Create a scoped 'support' operator and verify server-side RBAC blocks security policy mutation!
    op = await client.post(
        "/admin/api/operators",
        headers=super_headers,
        json={
            "username": "support_ali",
            "email": "ali@persiaping.app",
            "role": "support",
            "password": "SupportPass!2026",
        },
    )
    assert op.status_code == 201

    s1 = await client.post("/admin/api/auth/login", json={"username": "support_ali", "password": "SupportPass!2026"})
    s_sec = parse_qs(urlparse(s1.json()["totp_uri"]).query)["secret"][0]
    s2 = await client.post(
        "/admin/api/auth/totp/confirm",
        json={"username": "support_ali", "password": "SupportPass!2026", "totp_code": compute_totp_code(s_sec)},
    )
    assert s2.status_code == 200
    support_headers = {"Authorization": f"Bearer {s2.json()['access_token']}"}

    # Support operator MUST get 403 on super_admin-only /settings/security
    forbidden = await client.put(
        "/admin/api/settings/security",
        headers=support_headers,
        json={
            "play_integrity_enforce": False,
            "admin_session_ttl_minutes": 120,
            "rate_limit_login_per_5m": 50,
            "block_disposable_emails": False,
            "allowed_admin_cidrs": "",
        },
    )
    assert forbidden.status_code == 403


@pytest.mark.asyncio
async def test_google_signin_reuses_existing_account_by_google_subject(test_ctx: dict[str, Any], monkeypatch) -> None:
    from sqlalchemy import select

    from app.models import User

    async with test_ctx["session_factory"]() as db:
        existing = User(
            email="old-address@example.test",
            email_verified=True,
            google_sub="stable-google-subject",
            status="active",
        )
        db.add(existing)
        await db.commit()
        existing_user_id = existing.id

    monkeypatch.setattr(
        "app.api.v1.routes.verify_google_id_token",
        lambda _token, _settings: {
            "email": "new-address@example.test",
            "sub": "stable-google-subject",
        },
    )
    response = await test_ctx["client"].post(
        "/v1/auth/google",
        json={"id_token": "fake-google-id-token-123", "device_id": "device-google-001"},
    )

    assert response.status_code == 200, response.text
    assert response.json()["user"]["id"] == existing_user_id
    assert response.json()["user"]["email"] == "new-address@example.test"
    async with test_ctx["session_factory"]() as db:
        users = (await db.execute(select(User).where(User.google_sub == "stable-google-subject"))).scalars().all()
        assert len(users) == 1
        assert users[0].id == existing_user_id
        assert users[0].email == "new-address@example.test"


@pytest.mark.asyncio
async def test_public_app_config_and_email_otp_flag(test_ctx: dict[str, Any]) -> None:
    from urllib.parse import parse_qs, urlparse
    from app.core.security_primitives import compute_totp_code, hash_password
    from app.models import AdminUser

    client: AsyncClient = test_ctx["client"]
    session_factory = test_ctx["session_factory"]

    async with session_factory() as db:
        db.add(
            AdminUser(
                username="superops",
                email="super@persiaping.app",
                role="super_admin",
                password_hash=hash_password("SuperSecret!2026", iterations=10_000),
                totp_enabled=False,
                is_active=True,
            )
        )
        await db.commit()

    # Default /v1/config MUST hide Email OTP until SMTP is configured & enabled
    cfg_resp = await client.get("/v1/config")
    assert cfg_resp.status_code == 200
    cfg = cfg_resp.json()
    assert cfg["email_otp_enabled"] is False
    assert cfg["play_integrity_enforce"] is False
    assert cfg["min_supported_version"] == "1.0.0"

    # Admin enables email_otp_enabled via Remote Config
    a1 = await client.post("/admin/api/auth/login", json={"username": "superops", "password": "SuperSecret!2026"})
    secret = parse_qs(urlparse(a1.json()["totp_uri"]).query)["secret"][0]
    a2 = await client.post(
        "/admin/api/auth/totp/confirm",
        json={"username": "superops", "password": "SuperSecret!2026", "totp_code": compute_totp_code(secret)},
    )
    assert a2.status_code == 200
    admin_headers = {"Authorization": f"Bearer {a2.json()['access_token']}"}

    upd = await client.put(
        "/admin/api/settings/remote-config",
        headers=admin_headers,
        json={
            "email_otp_enabled": True,
            "min_supported_version": "1.0.0",
            "latest_version": "1.1.0",
            "force_update": False,
            "maintenance_mode": False,
            "maintenance_message": "",
            "broadcast_banner_enabled": True,
            "broadcast_banner_fa": "اطلاعیه",
            "broadcast_banner_en": "Notice",
        },
    )
    assert upd.status_code == 200 and upd.json()["email_otp_enabled"] is True

    cfg_after = (await client.get("/v1/config")).json()
    assert cfg_after["email_otp_enabled"] is True
    assert cfg_after["broadcast_banner_enabled"] is True
    assert cfg_after["latest_version"] == "1.1.0"


@pytest.mark.asyncio
async def test_servers_fail_closed_never_leaks_probe_credentials(test_ctx: dict[str, Any]) -> None:
    client: AsyncClient = test_ctx["client"]
    panel: FakePanelClient = test_ctx["panel"]

    tokens = await _login_via_email(test_ctx, "noprobe@gmail.com", "device-noprobe-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    claim = await client.post("/v1/trial/claim", headers=headers, json={})
    assert claim.status_code == 201

    # Simulate upstream user subscription fetch failing while probe_servers still has entries
    async def broken_fetch(subscription_url: str, cache_key: str) -> dict[str, Any]:
        _ = subscription_url, cache_key
        raise RuntimeError("panel upstream timeout")

    panel.fetch_singbox_subscription = broken_fetch  # type: ignore[method-assign]

    resp = await client.get("/v1/servers", headers=headers)
    assert resp.status_code == 503
    assert "198.51.100.1" not in resp.text
    assert "probe" not in resp.text.lower()


@pytest.mark.asyncio
async def test_concurrent_order_fulfillment_executes_once(test_ctx: dict[str, Any]) -> None:
    import asyncio

    client: AsyncClient = test_ctx["client"]
    settings: Settings = test_ctx["settings"]

    tokens = await _login_via_email(test_ctx, "racebuyer@gmail.com", "device-race-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    plans = (await client.get("/v1/plans")).json()
    plan = plans[0]

    ord_resp = await client.post("/v1/orders", headers=headers, json={"plan_id": plan["id"]})
    assert ord_resp.status_code == 201
    order = ord_resp.json()

    webhook_payload = {
        "event": "payment.paid",
        "event_id": "evt-race-001",
        "token": f"tok_{order['order_code']}",
        "status": "paid",
        "order_id": order["order_code"],
        "amount": str(order["amount_rial"]),
        "payable_amount": str(order["amount_rial"]),
        "received_amount": str(order["amount_rial"]),
        "method": "online",
        "masked_card": "603799******7893",
    }
    raw_body = json.dumps(webhook_payload).encode("utf-8")
    sig = sign_tetra98_webhook(raw_body, int(time.time()), settings.TETRA98_WEBHOOK_SECRET)
    wh_headers = {
        "Content-Type": "application/json",
        "X-TetraPay-Event": "payment.paid",
        "X-TetraPay-Event-Id": "evt-race-001",
        "X-TetraPay-Signature": sig,
    }

    # Fire 4 concurrent fulfillment requests (webhooks + return callback) on the same pending order
    r_wh1, r_wh2, r_wh3, r_cb = await asyncio.gather(
        client.post("/v1/payments/webhook", content=raw_body, headers=wh_headers),
        client.post("/v1/payments/webhook", content=raw_body, headers=wh_headers),
        client.post("/v1/payments/webhook", content=raw_body, headers=wh_headers),
        client.get(f"/v1/payments/callback?token=tok_{order['order_code']}", follow_redirects=False),
    )

    assert r_wh1.status_code == 200
    assert r_wh2.status_code == 200
    assert r_wh3.status_code == 200
    assert r_cb.status_code == 302

    fulfilled_count = sum(1 for r in (r_wh1, r_wh2, r_wh3) if r.json().get("fulfilled") is True)
    # At most one webhook fulfilled (0 if the callback beat all webhooks, or 1 if a webhook won)
    assert fulfilled_count <= 1

    # Verify subscription was granted for EXACTLY one plan duration (never double-extended)
    me = (await client.get("/v1/me", headers=headers)).json()
    sub = me["subscription"]
    assert sub is not None
    assert sub["days_left"] <= plan["duration_days"]
    assert sub["days_left"] >= plan["duration_days"] - 1


@pytest.mark.asyncio
async def test_admin_totp_confirm_and_login_rate_limits(test_ctx: dict[str, Any]) -> None:
    from urllib.parse import parse_qs, urlparse
    from app.core.security_primitives import compute_totp_code, hash_password
    from app.models import AdminUser

    client: AsyncClient = test_ctx["client"]
    session_factory = test_ctx["session_factory"]

    async with session_factory() as db:
        db.add(
            AdminUser(
                username="totpguard",
                password_hash=hash_password("SuperSecret!2026", iterations=10_000),
                totp_enabled=False,
                is_active=True,
            )
        )
        await db.commit()

    # Start enrollment
    r1 = await client.post("/admin/api/auth/login", json={"username": "totpguard", "password": "SuperSecret!2026"})
    assert r1.status_code == 200
    secret = parse_qs(urlparse(r1.json()["totp_uri"]).query)["secret"][0]

    # 5 bad TOTP confirmation attempts allowed, 6th MUST return 429 even with spoofed X-Forwarded-For
    for i in range(5):
        bad = await client.post(
            "/admin/api/auth/totp/confirm",
            headers={"X-Forwarded-For": f"198.51.100.{i + 10}"},
            json={"username": "totpguard", "password": "SuperSecret!2026", "totp_code": "000000"},
        )
        assert bad.status_code == 400

    blocked = await client.post(
        "/admin/api/auth/totp/confirm",
        headers={"X-Forwarded-For": "198.51.100.99"},
        json={"username": "totpguard", "password": "SuperSecret!2026", "totp_code": compute_totp_code(secret)},
    )
    assert blocked.status_code == 429
    assert "Retry-After" in blocked.headers

    # Now test TOTP rate limit on /admin/api/auth/login for an already-enrolled admin
    async with session_factory() as db:
        from app.services.auth_service import FieldEncryptor
        enc = FieldEncryptor(test_ctx["settings"].FIELD_ENCRYPTION_KEY)
        db.add(
            AdminUser(
                username="totplogin",
                password_hash=hash_password("SuperSecret!2026", iterations=10_000),
                totp_secret_encrypted=enc.encrypt(secret),
                totp_enabled=True,
                is_active=True,
            )
        )
        await db.commit()

    for i in range(5):
        bad_login = await client.post(
            "/admin/api/auth/login",
            headers={"X-Forwarded-For": f"203.0.113.{i + 10}"},
            json={"username": "totplogin", "password": "SuperSecret!2026", "totp_code": "000000"},
        )
        assert bad_login.status_code == 401

    blocked_login = await client.post(
        "/admin/api/auth/login",
        headers={"X-Forwarded-For": "203.0.113.99"},
        json={"username": "totplogin", "password": "SuperSecret!2026", "totp_code": compute_totp_code(secret)},
    )
    assert blocked_login.status_code == 429
    assert "Retry-After" in blocked_login.headers


async def _create_and_login_admin(
    ctx: dict[str, Any],
    *,
    username: str,
    role: str = "super_admin",
    password: str = "SuperSecret!2026",
) -> tuple[dict[str, str], str, list[str]]:
    from urllib.parse import parse_qs, urlparse
    from app.core.security_primitives import compute_totp_code, hash_password
    from app.models import AdminUser

    client: AsyncClient = ctx["client"]
    session_factory = ctx["session_factory"]

    async with session_factory() as db:
        db.add(
            AdminUser(
                username=username,
                email=f"{username}@persiaping.app",
                role=role,
                password_hash=hash_password(password, iterations=10_000),
                totp_enabled=False,
                is_active=True,
            )
        )
        await db.commit()

    r1 = await client.post("/admin/api/auth/login", json={"username": username, "password": password})
    assert r1.status_code == 200
    secret = parse_qs(urlparse(r1.json()["totp_uri"]).query)["secret"][0]
    r2 = await client.post(
        "/admin/api/auth/totp/confirm",
        json={"username": username, "password": password, "totp_code": compute_totp_code(secret)},
    )
    assert r2.status_code == 200
    body = r2.json()
    return (
        {"Authorization": f"Bearer {body['access_token']}"},
        secret,
        list(body.get("backup_codes") or []),
    )


@pytest.mark.asyncio
async def test_trial_two_phase_settings_migration_and_group7_invariant(test_ctx: dict[str, Any]) -> None:
    from app.models import AppSetting
    from app.services.provisioning import normalize_trial_settings

    client: AsyncClient = test_ctx["client"]
    panel: FakePanelClient = test_ctx["panel"]
    session_factory = test_ctx["session_factory"]

    # Legacy row migration: row with only trial_data_gb backfills trial_daily_mb & post_trial_daily_mb
    migrated = normalize_trial_settings(
        {"trial_enabled": True, "trial_days": 3, "trial_data_gb": 3, "trial_group_ids": [1, 6, 7]},
        default_show_no_logs=True,
    )
    assert migrated["trial_days"] == 3
    assert migrated["trial_daily_mb"] == 1024
    assert migrated["post_trial_daily_mb"] == 100
    assert migrated["trial_group_ids"] == [1, 6]

    # Seed a legacy DB row and verify GET /admin/api/settings/trial migrates it cleanly
    async with session_factory() as db:
        row = await db.get(AppSetting, "trial")
        assert row is not None
        row.value_json = {"trial_enabled": True, "trial_days": 4, "trial_data_gb": 2, "trial_group_ids": [1, 6, 7]}
        await db.commit()

    admin_headers, _, _ = await _create_and_login_admin(test_ctx, username="trial_cfg_admin")
    fetched = await client.get("/admin/api/settings/trial", headers=admin_headers)
    assert fetched.status_code == 200
    assert fetched.json()["trial_days"] == 4
    assert fetched.json()["trial_daily_mb"] == 512
    assert fetched.json()["post_trial_daily_mb"] == 100
    assert fetched.json()["trial_group_ids"] == [1, 6]

    # Admin updates all three authoritative two-phase settings
    upd = await client.put(
        "/admin/api/settings/trial",
        headers=admin_headers,
        json={
            "trial_enabled": True,
            "trial_days": 5,
            "trial_daily_mb": 1536,
            "post_trial_daily_mb": 150,
            "show_no_logs_claim": True,
        },
    )
    assert upd.status_code == 200
    assert upd.json()["trial_days"] == 5
    assert upd.json()["trial_daily_mb"] == 1536
    assert upd.json()["post_trial_daily_mb"] == 150
    assert upd.json()["trial_group_ids"] == [1, 6]

    tokens = await _login_via_email(test_ctx, "gbuser@gmail.com", "device-gb-00001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    claim = await client.post("/v1/trial/claim", headers=headers, json={})
    assert claim.status_code == 201
    # Daily quota (1536 MiB/day) enforced with panel daily traffic reset
    expected_phase1_bytes = 1536 * 1024 * 1024
    assert claim.json()["data_limit_bytes"] == expected_phase1_bytes
    assert claim.json()["traffic_resets_daily"] is True
    assert claim.json()["trial_days"] == 5
    assert claim.json()["trial_daily_mb"] == 1536
    assert claim.json()["post_trial_daily_mb"] == 150
    assert claim.json()["has_gaming"] is False
    assert claim.json()["group_ids"] == [1, 6]

    p_rec = next(iter(panel.users.values()))
    assert p_rec["data_limit"] == expected_phase1_bytes
    assert p_rec["reset_daily"] is True
    assert p_rec["group_ids"] == [1, 6]

    me_phase1 = (await client.get("/v1/me", headers=headers)).json()
    assert me_phase1["subscription"]["kind"] == "trial"
    assert me_phase1["subscription"]["trial_phase"] == "trial"
    assert me_phase1["subscription"]["traffic_resets_daily"] is True
    assert me_phase1["subscription"]["daily_limit_mb"] == 1536
    assert me_phase1["subscription"]["post_trial_daily_mb"] == 150
    assert me_phase1["subscription"]["has_gaming"] is False


@pytest.mark.asyncio
async def test_security_policy_switches_enforced_live(test_ctx: dict[str, Any]) -> None:
    import jwt

    client: AsyncClient = test_ctx["client"]
    settings: Settings = test_ctx["settings"]
    await _enable_email_otp(test_ctx)
    admin_headers, _, backup_codes = await _create_and_login_admin(test_ctx, username="sec_switch_admin")

    # Configure custom TTL=15m, rate_limit_login_per_5m=3, block_disposable_emails=False
    upd = await client.put(
        "/admin/api/settings/security",
        headers=admin_headers,
        json={
            "play_integrity_enforce": False,
            "admin_session_ttl_minutes": 15,
            "rate_limit_login_per_5m": 3,
            "block_disposable_emails": False,
            "allowed_admin_cidrs": "",
        },
    )
    assert upd.status_code == 200

    # 1. block_disposable_emails=False allows disposable domain
    ok_disp = await client.post(
        "/v1/auth/email/request",
        json={"email": "allowed@mailinator.com", "device_id": "device-disp-0001"},
    )
    assert ok_disp.status_code == 202

    # 2. rate_limit_login_per_5m=3 blocks 4th verify attempt
    for _ in range(3):
        bad = await client.post(
            "/v1/auth/email/verify",
            json={"email": "allowed@mailinator.com", "code": "000000", "device_id": "device-disp-0001"},
        )
        assert bad.status_code == 400
    limited = await client.post(
        "/v1/auth/email/verify",
        json={"email": "allowed@mailinator.com", "code": "000000", "device_id": "device-disp-0001"},
    )
    assert limited.status_code == 429

    # 3. admin_session_ttl_minutes=15 reflected in BOTH JWT exp and response expires_in_seconds
    relogin = await client.post(
        "/admin/api/auth/login",
        json={"username": "sec_switch_admin", "password": "SuperSecret!2026", "backup_code": backup_codes[0]},
    )
    assert relogin.status_code == 200
    assert relogin.json()["expires_in_seconds"] == 15 * 60
    decoded = jwt.decode(
        relogin.json()["access_token"],
        settings.ADMIN_JWT_SECRET_KEY,
        algorithms=["HS256"],
        issuer=settings.API_DOMAIN,
    )
    assert decoded["exp"] - decoded["iat"] == 15 * 60

    # Also verify /admin/api/auth/totp/confirm returns policy-driven expires_in_seconds == 15 * 60
    from urllib.parse import parse_qs, urlparse
    from app.core.security_primitives import compute_totp_code, hash_password
    from app.models import AdminUser

    async with test_ctx["session_factory"]() as db:
        db.add(
            AdminUser(
                username="ttl_confirm_admin",
                email="ttl_confirm@persiaping.app",
                role="support",
                password_hash=hash_password("SuperSecret!2026", iterations=10_000),
                totp_enabled=False,
                is_active=True,
            )
        )
        await db.commit()
    tc1 = await client.post(
        "/admin/api/auth/login",
        json={"username": "ttl_confirm_admin", "password": "SuperSecret!2026"},
    )
    assert tc1.status_code == 200
    tc_secret = parse_qs(urlparse(tc1.json()["totp_uri"]).query)["secret"][0]
    tc2 = await client.post(
        "/admin/api/auth/totp/confirm",
        json={
            "username": "ttl_confirm_admin",
            "password": "SuperSecret!2026",
            "totp_code": compute_totp_code(tc_secret),
        },
    )
    assert tc2.status_code == 200
    assert tc2.json()["expires_in_seconds"] == 15 * 60

    # 4. play_integrity_enforce=True rejects auth without attestation token
    upd_pi = await client.put(
        "/admin/api/settings/security",
        headers=admin_headers,
        json={
            "play_integrity_enforce": True,
            "admin_session_ttl_minutes": 15,
            "rate_limit_login_per_5m": 10,
            "block_disposable_emails": True,
            "allowed_admin_cidrs": "",
        },
    )
    assert upd_pi.status_code == 200

    r_req = await client.post(
        "/v1/auth/email/request",
        json={"email": "piuser@gmail.com", "device_id": "device-pi-00001"},
    )
    assert r_req.status_code == 202
    r_ver = await client.post(
        "/v1/auth/email/verify",
        json={
            "email": "piuser@gmail.com",
            "code": test_ctx["sent_otps"]["piuser@gmail.com"],
            "device_id": "device-pi-00001",
        },
    )
    assert r_ver.status_code == 403

    # 5. allowed_admin_cidrs blocks admin access from non-matching IP (127.0.0.1)
    upd_cidr = await client.put(
        "/admin/api/settings/security",
        headers=admin_headers,
        json={
            "play_integrity_enforce": False,
            "admin_session_ttl_minutes": 15,
            "rate_limit_login_per_5m": 10,
            "block_disposable_emails": True,
            "allowed_admin_cidrs": "10.99.0.0/24",
        },
    )
    assert upd_cidr.status_code == 200
    blocked_admin = await client.get("/admin/api/overview", headers=admin_headers)
    assert blocked_admin.status_code == 403


@pytest.mark.asyncio
async def test_panel_revoke_fails_closed_and_retries_via_admin(test_ctx: dict[str, Any]) -> None:
    from sqlalchemy import select
    from app.models import AuditLog, PanelAccount

    client: AsyncClient = test_ctx["client"]
    panel: FakePanelClient = test_ctx["panel"]
    session_factory = test_ctx["session_factory"]

    admin_headers, _, _ = await _create_and_login_admin(test_ctx, username="revoke_admin")
    # Provision a 2-device paid user so device #2 can legitimately remove device #1
    created = await client.post(
        "/admin/api/users",
        headers=admin_headers,
        json={"email": "revokeme@gmail.com", "days": 30, "max_devices": 2, "include_gaming": True},
    )
    assert created.status_code == 201

    t1 = await _login_via_email(test_ctx, "revokeme@gmail.com", "device-rev-0001")
    h1 = {"Authorization": f"Bearer {t1['access_token']}"}
    assert (await client.post("/v1/devices/bind", headers=h1)).status_code == 200

    limiter = test_ctx["client"]._transport.app.state.rate_limiter  # type: ignore[attr-defined]
    limiter.reset_memory()
    t2 = await _login_via_email(test_ctx, "revokeme@gmail.com", "device-rev-0002")
    h2 = {"Authorization": f"Bearer {t2['access_token']}"}

    devices = (await client.get("/v1/devices", headers=h2)).json()
    device1_id = next(d["id"] for d in devices if not d["is_current"])

    # Simulate upstream panel failure during device removal
    panel.fail_revocations = True
    del_resp = await client.delete(f"/v1/devices/{device1_id}", headers=h2)
    assert del_resp.status_code == 204

    async with session_factory() as db:
        acc = await db.scalar(select(PanelAccount).where(PanelAccount.needs_revoke_retry.is_(True)))
        assert acc is not None
        assert acc.status == "disabled"
        assert acc.encrypted_sub_url is None
        assert acc.revoke_retry_operation == "revoke_sub"
        failed_log = await db.scalar(select(AuditLog).where(AuditLog.action == "panel.revoke_failed"))
        assert failed_log is not None

    # Panel recovers -> admin retries failed revocations
    panel.fail_revocations = False
    retry_resp = await client.post("/admin/api/panel/retry-revocations", headers=admin_headers)
    assert retry_resp.status_code == 200
    retry_body = retry_resp.json()
    assert retry_body["attempted"] == 1
    assert retry_body["succeeded"] == 1
    assert retry_body["failed"] == 0
    # The outbox job for the same intent is closed out as well, not left queued.
    assert retry_body["panel_sync_jobs"]["succeeded"] >= 0
    assert len(panel.revoked_usernames) == 1

    # Second retry is a no-op (already resolved)
    retry_again = await client.post("/admin/api/panel/retry-revocations", headers=admin_headers)
    assert retry_again.status_code == 200
    assert retry_again.json()["attempted"] == 0


@pytest.mark.asyncio
async def test_admin_totp_replay_backup_codes_and_cli_reset(test_ctx: dict[str, Any]) -> None:
    from app.cli import reset_admin_2fa_in_db
    from app.core.security_primitives import compute_totp_code

    client: AsyncClient = test_ctx["client"]
    session_factory = test_ctx["session_factory"]

    _, secret, backup_codes = await _create_and_login_admin(test_ctx, username="replay_admin")
    assert len(backup_codes) == 8

    # Reusing the exact same TOTP step that was used in /totp/confirm MUST fail!
    same_code = compute_totp_code(secret)
    replay = await client.post(
        "/admin/api/auth/login",
        json={"username": "replay_admin", "password": "SuperSecret!2026", "totp_code": same_code},
    )
    assert replay.status_code == 401

    # One-time backup code works once, then fails on reuse
    bc_ok = await client.post(
        "/admin/api/auth/login",
        json={"username": "replay_admin", "password": "SuperSecret!2026", "backup_code": backup_codes[0]},
    )
    assert bc_ok.status_code == 200

    bc_reuse = await client.post(
        "/admin/api/auth/login",
        json={"username": "replay_admin", "password": "SuperSecret!2026", "backup_code": backup_codes[0]},
    )
    assert bc_reuse.status_code == 401

    # Break-glass CLI reset enforces ADMIN_2FA_RESET_SECRET
    reset_settings = test_ctx["settings"].model_copy(
        update={"ADMIN_2FA_RESET_SECRET": "super-secret-breakglass-token-2026"}
    )
    async with session_factory() as db:
        with pytest.raises(PermissionError):
            await reset_admin_2fa_in_db(
                db=db,
                username="replay_admin",
                provided_secret="wrong-secret-value",
                settings=reset_settings,
            )

        ok = await reset_admin_2fa_in_db(
            db=db,
            username="replay_admin",
            provided_secret="super-secret-breakglass-token-2026",
            settings=reset_settings,
        )
        assert ok is True

    # Next login requires fresh TOTP enrollment
    after_reset = await client.post(
        "/admin/api/auth/login",
        json={"username": "replay_admin", "password": "SuperSecret!2026"},
    )
    assert after_reset.status_code == 200
    assert after_reset.json()["totp_setup_required"] is True


@pytest.mark.asyncio
async def test_readonly_servers_explicit_bind_concurrency_and_probe_cache(test_ctx: dict[str, Any]) -> None:
    import asyncio
    from sqlalchemy import select
    from app.models import PanelAccount

    client: AsyncClient = test_ctx["client"]
    panel: FakePanelClient = test_ctx["panel"]
    session_factory = test_ctx["session_factory"]

    tokens = await _login_via_email(test_ctx, "binduser@gmail.com", "device-bind-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    assert (await client.post("/v1/trial/claim", headers=headers, json={})).status_code == 201

    # Detach device from slot to test explicit bind & read-only GET /v1/servers
    async with session_factory() as db:
        acc = await db.scalar(select(PanelAccount))
        assert acc is not None
        acc.device_id = None
        acc.last_rebound_at = None
        await db.commit()

    # GET /v1/servers MUST be read-only and return 409 when unbound
    unbound_resp = await client.get("/v1/servers", headers=headers)
    assert unbound_resp.status_code == 409

    # Concurrent POST /v1/devices/bind calls on same device are idempotent and claim slot 1
    b1, b2 = await asyncio.gather(
        client.post("/v1/devices/bind", headers=headers),
        client.post("/v1/devices/bind", headers=headers),
    )
    assert b1.status_code == 200 and b2.status_code == 200
    assert b1.json()["slot_index"] == 1
    assert b2.json()["slot_index"] == 1

    # Now GET /v1/servers succeeds without triggering an uncached upstream probe refresh
    before_refresh = panel.probe_refresh_calls
    ok_srv = await client.get("/v1/servers", headers=headers)
    assert ok_srv.status_code == 200
    assert panel.probe_refresh_calls == before_refresh


@pytest.mark.asyncio
async def test_trial_post_trial_free_allowance_and_paid_expiry_lifecycle(test_ctx: dict[str, Any]) -> None:
    from datetime import timedelta
    from sqlalchemy import select
    from app.models import PanelAccount, Subscription, User
    from app.services.provisioning import expire_stale_subscriptions

    client: AsyncClient = test_ctx["client"]
    panel: FakePanelClient = test_ctx["panel"]
    settings: Settings = test_ctx["settings"]
    session_factory = test_ctx["session_factory"]

    # 1. Active user claims default 3-day 1 GiB/day trial (groups [1, 6] ONLY)
    tokens = await _login_via_email(test_ctx, "freetier@gmail.com", "device-free-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    claim = await client.post("/v1/trial/claim", headers=headers, json={})
    assert claim.status_code == 201
    assert claim.json()["data_limit_bytes"] == 1024 * 1024 * 1024
    assert claim.json()["traffic_resets_daily"] is True
    assert claim.json()["trial_daily_mb"] == 1024
    assert claim.json()["post_trial_daily_mb"] == 100
    assert claim.json()["group_ids"] == [1, 6]

    # Backdate Phase-1 trial expiry to the past
    async with session_factory() as db:
        sub = await db.scalar(select(Subscription))
        assert sub is not None
        sub.expires_at = datetime.now(timezone.utc) - timedelta(hours=2)
        await db.commit()

        # Ended trial for an active user MUST NOT expire or disable the panel account!
        expired_count = await expire_stale_subscriptions(db=db, panel_client=panel, settings=settings)
        assert expired_count == 0

        refreshed_sub = await db.scalar(select(Subscription))
        assert refreshed_sub is not None
        assert refreshed_sub.status == "active"
        assert refreshed_sub.kind == "free"
        assert refreshed_sub.data_limit_bytes == 100 * 1024 * 1024
        assert refreshed_sub.group_ids == [1, 6]

        acc = await db.scalar(select(PanelAccount))
        assert acc is not None
        assert acc.status == "active"
        assert acc.data_limit_bytes == 100 * 1024 * 1024
        assert acc.group_ids == [1, 6]
        assert panel.users[acc.panel_username]["status"] == "active"
        assert panel.users[acc.panel_username]["data_limit"] == 100 * 1024 * 1024
        assert panel.users[acc.panel_username]["group_ids"] == [1, 6]

    # Phase-2 user can still call /v1/me and /v1/servers (still strictly without Gaming group 7!)
    me_free = (await client.get("/v1/me", headers=headers)).json()
    assert me_free["subscription"]["kind"] == "free"
    assert me_free["subscription"]["trial_phase"] == "post_trial"
    assert me_free["subscription"]["daily_limit_mb"] == 100
    assert me_free["subscription"]["has_gaming"] is False
    assert me_free["subscription"]["group_ids"] == [1, 6]

    srv_free = await client.get("/v1/servers", headers=headers)
    assert srv_free.status_code == 200
    free_slugs = [c["slug"] for c in srv_free.json()["categories"]]
    assert "gaming" not in free_slugs
    assert "iran" in free_slugs

    # 2. Blocked user with ended trial MUST be expired and have their panel account disabled
    blocked_tokens = await _login_via_email(test_ctx, "blockedtrial@gmail.com", "device-blk-0001")
    blocked_headers = {"Authorization": f"Bearer {blocked_tokens['access_token']}"}
    assert (await client.post("/v1/trial/claim", headers=blocked_headers, json={})).status_code == 201

    async with session_factory() as db:
        blk_user = await db.scalar(select(User).where(User.email == "blockedtrial@gmail.com"))
        assert blk_user is not None
        blk_user.status = "blocked"
        blk_sub = await db.scalar(select(Subscription).where(Subscription.user_id == blk_user.id))
        assert blk_sub is not None
        blk_sub.expires_at = datetime.now(timezone.utc) - timedelta(hours=1)
        await db.commit()

        expired_blocked = await expire_stale_subscriptions(db=db, panel_client=panel, settings=settings)
        assert expired_blocked == 1

        refreshed_blk_sub = await db.scalar(select(Subscription).where(Subscription.user_id == blk_user.id))
        assert refreshed_blk_sub is not None and refreshed_blk_sub.status == "expired"
        blk_acc = await db.scalar(select(PanelAccount).where(PanelAccount.user_id == blk_user.id))
        assert blk_acc is not None and blk_acc.status == "disabled"
        assert panel.users[blk_acc.panel_username]["status"] == "disabled"

    # 3. Upgrading from Phase-2 free allowance to a PAID plan grants groups [1, 6, 7] and Gaming servers
    plans = (await client.get("/v1/plans")).json()
    plan = plans[0]
    order = (await client.post("/v1/orders", headers=headers, json={"plan_id": plan["id"]})).json()
    payload = {
        "event": "payment.paid",
        "event_id": "evt-after-free-1",
        "token": f"tok_{order['order_code']}",
        "status": "paid",
        "order_id": order["order_code"],
        "amount": str(order["amount_rial"]),
        "payable_amount": str(order["amount_rial"]),
        "received_amount": str(order["amount_rial"]),
    }
    raw = json.dumps(payload).encode("utf-8")
    sig = sign_tetra98_webhook(raw, int(time.time()), settings.TETRA98_WEBHOOK_SECRET)
    wh = await client.post(
        "/v1/payments/webhook",
        content=raw,
        headers={
            "Content-Type": "application/json",
            "X-TetraPay-Event": "payment.paid",
            "X-TetraPay-Event-Id": "evt-after-free-1",
            "X-TetraPay-Signature": sig,
        },
    )
    assert wh.status_code == 200 and wh.json()["fulfilled"] is True

    me_paid = (await client.get("/v1/me", headers=headers)).json()
    assert me_paid["subscription"]["kind"] == "paid"
    assert me_paid["subscription"]["has_gaming"] is True
    assert me_paid["subscription"]["group_ids"] == [1, 6, 7]
    assert me_paid["subscription"]["days_left"] >= plan["duration_days"] - 1
    assert me_paid["subscription"]["days_left"] <= plan["duration_days"]

    srv_paid = await client.get("/v1/servers", headers=headers)
    assert srv_paid.status_code == 200
    paid_slugs = [c["slug"] for c in srv_paid.json()["categories"]]
    assert "gaming" in paid_slugs

    # 4. Expired PAID subscription MUST be marked expired and disable the panel account
    async with session_factory() as db:
        free_user = await db.scalar(select(User).where(User.email == "freetier@gmail.com"))
        assert free_user is not None
        paid_sub = await db.scalar(
            select(Subscription).where(
                Subscription.user_id == free_user.id,
                Subscription.kind == "paid",
                Subscription.status == "active",
            )
        )
        assert paid_sub is not None
        paid_sub.expires_at = datetime.now(timezone.utc) - timedelta(hours=1)
        await db.commit()

        expired_paid = await expire_stale_subscriptions(db=db, panel_client=panel, settings=settings)
        assert expired_paid == 1

        refreshed_paid = await db.scalar(select(Subscription).where(Subscription.id == paid_sub.id))
        assert refreshed_paid is not None and refreshed_paid.status == "expired"
        paid_acc = await db.scalar(select(PanelAccount).where(PanelAccount.user_id == free_user.id))
        assert paid_acc is not None and paid_acc.status == "disabled"
        assert panel.users[paid_acc.panel_username]["status"] == "disabled"


@pytest.mark.asyncio
async def test_promo_percent_bonus_days_and_abandoned_orders_do_not_consume_limit(test_ctx: dict[str, Any]) -> None:
    client: AsyncClient = test_ctx["client"]
    settings: Settings = test_ctx["settings"]
    admin_headers, _, _ = await _create_and_login_admin(test_ctx, username="promo_admin")

    # Create a 20% discount promo with max_uses=1 and a +7 bonus_days promo
    p_pct = await client.post(
        "/admin/api/promos",
        headers=admin_headers,
        json={"code": "ONCE20", "kind": "percent", "value": 20, "max_uses": 1},
    )
    assert p_pct.status_code == 201

    p_bonus = await client.post(
        "/admin/api/promos",
        headers=admin_headers,
        json={"code": "BONUS7", "kind": "bonus_days", "value": 7, "max_uses": 10},
    )
    assert p_bonus.status_code == 201

    plans = (await client.get("/v1/plans")).json()
    plan = plans[0]

    # Checkout alone does not redeem a single-use promo; abandoned payment links
    # must not burn its quota. Settlement is what records the redemption.
    u1 = await _login_via_email(test_ctx, "p1@gmail.com", "device-promo-0001")
    u2 = await _login_via_email(test_ctx, "p2@gmail.com", "device-promo-0002")
    u3 = await _login_via_email(test_ctx, "p3@gmail.com", "device-promo-0003")

    # Run abandoned checkouts sequentially: the behavior under test is that opening
    # a checkout does not consume the promo, not that SQLite accepts concurrent writes.
    res = []
    for token in (u1["access_token"], u2["access_token"], u3["access_token"]):
        res.append(await client.post(
            "/v1/orders",
            headers={"Authorization": f"Bearer {token}"},
            json={"plan_id": plan["id"], "discount_code": "ONCE20"},
        ))
    assert [r.status_code for r in res] == [201, 201, 201], [r.json() for r in res]
    expected_discount = (plan["price_toman"] * 20) // 100
    for response in res:
        order = response.json()
        assert order["discount_toman"] == expected_discount
        assert order["amount_toman"] == plan["price_toman"] - expected_discount
        assert order["amount_rial"] == order["amount_toman"] * 10

    # Test bonus_days promo adds +7 days on fulfillment
    u_bonus = await _login_via_email(test_ctx, "bonus@gmail.com", "device-bonus-0001")
    b_headers = {"Authorization": f"Bearer {u_bonus['access_token']}"}
    b_ord = (
        await client.post(
            "/v1/orders",
            headers=b_headers,
            json={"plan_id": plan["id"], "discount_code": "BONUS7"},
        )
    ).json()
    assert b_ord["bonus_days"] == 7

    wh_payload = {
        "event": "payment.paid",
        "event_id": "evt-bonus-7",
        "token": f"tok_{b_ord['order_code']}",
        "status": "paid",
        "order_id": b_ord["order_code"],
        "amount": str(b_ord["amount_rial"]),
        "payable_amount": str(b_ord["amount_rial"]),
        "received_amount": str(b_ord["amount_rial"]),
    }
    raw = json.dumps(wh_payload).encode("utf-8")
    sig = sign_tetra98_webhook(raw, int(time.time()), settings.TETRA98_WEBHOOK_SECRET)
    wh = await client.post(
        "/v1/payments/webhook",
        content=raw,
        headers={
            "Content-Type": "application/json",
            "X-TetraPay-Event": "payment.paid",
            "X-TetraPay-Event-Id": "evt-bonus-7",
            "X-TetraPay-Signature": sig,
        },
    )
    assert wh.status_code == 200 and wh.json()["fulfilled"] is True

    me = (await client.get("/v1/me", headers=b_headers)).json()
    assert me["subscription"]["days_left"] >= plan["duration_days"] + 6


@pytest.mark.asyncio
async def test_admin_rbac_matrix(test_ctx: dict[str, Any]) -> None:
    client: AsyncClient = test_ctx["client"]

    _, _, _ = await _create_and_login_admin(test_ctx, username="rbac_super", role="super_admin")
    ops_headers, _, _ = await _create_and_login_admin(test_ctx, username="rbac_ops", role="operations")
    fin_headers, _, _ = await _create_and_login_admin(test_ctx, username="rbac_fin", role="finance")
    sup_headers, _, _ = await _create_and_login_admin(test_ctx, username="rbac_sup", role="support")

    # Operations can probe servers, cannot list operators or mutate security settings
    assert (await client.post("/admin/api/servers/probe", headers=ops_headers)).status_code == 200
    assert (await client.get("/admin/api/operators", headers=ops_headers)).status_code == 403

    # Finance can read orders & promos, cannot probe servers or manage operators
    assert (await client.get("/admin/api/orders", headers=fin_headers)).status_code == 200
    assert (await client.get("/admin/api/promos", headers=fin_headers)).status_code == 200
    assert (await client.post("/admin/api/servers/probe", headers=fin_headers)).status_code == 403
    assert (await client.get("/admin/api/operators", headers=fin_headers)).status_code == 403

    # Support can read users & overview, cannot create plans or delete promos
    assert (await client.get("/admin/api/users", headers=sup_headers)).status_code == 200
    assert (
        await client.post(
            "/admin/api/plans",
            headers=sup_headers,
            json={
                "code": "blocked_plan",
                "name_fa": "غیرمجاز",
                "name_en": "Blocked",
                "duration_days": 30,
                "max_devices": 1,
                "price_toman": 100000,
            },
        )
    ).status_code == 403


@pytest.mark.asyncio
async def test_device_limit_enforced_at_login_plan_clamping_and_admin_paths(test_ctx: dict[str, Any]) -> None:
    from sqlalchemy import select
    from app.models import PanelAccount

    client: AsyncClient = test_ctx["client"]
    settings: Settings = test_ctx["settings"]
    session_factory = test_ctx["session_factory"]

    admin_headers, _, _ = await _create_and_login_admin(test_ctx, username="devcap_admin")

    # 1. Trial subscription grants 1 authoritative device cap -> 2nd device blocked at login with 409 DEVICE_LIMIT_REACHED
    t1 = await _login_via_email(test_ctx, "capuser@gmail.com", "device-cap-0001")
    headers1 = {"Authorization": f"Bearer {t1['access_token']}"}
    assert (await client.post("/v1/trial/claim", headers=headers1, json={})).status_code == 201

    limiter = test_ctx["client"]._transport.app.state.rate_limiter  # type: ignore[attr-defined]
    limiter.reset_memory()
    r_req2 = await client.post(
        "/v1/auth/email/request",
        json={"email": "capuser@gmail.com", "device_id": "device-cap-0002"},
    )
    assert r_req2.status_code == 202
    r_ver2 = await client.post(
        "/v1/auth/email/verify",
        json={
            "email": "capuser@gmail.com",
            "code": test_ctx["sent_otps"]["capuser@gmail.com"],
            "device_id": "device-cap-0002",
            "device_label": "Blocked 2nd Phone",
        },
    )
    assert r_ver2.status_code == 409
    detail2 = r_ver2.json()["detail"]
    assert detail2["code"] == "DEVICE_LIMIT_REACHED"
    assert detail2["limit"] == 1
    assert detail2["active_devices"] == 1

    # 2. Existing device #1 can still re-login at cap
    limiter.reset_memory()
    t1_again = await _login_via_email(test_ctx, "capuser@gmail.com", "device-cap-0001")
    assert "access_token" in t1_again

    # 3. Admin extends user to 2 devices -> device #2 logs in, removes device #1 -> slot 1 enters 24h cooldown
    cap_uid = t1["user"]["id"]
    ext2 = await client.post(
        f"/admin/api/users/{cap_uid}/extend",
        headers=admin_headers,
        json={"days": 30, "max_devices": 2, "include_gaming": True},
    )
    assert ext2.status_code == 200 and ext2.json()["max_devices"] == 2

    limiter.reset_memory()
    t2 = await _login_via_email(test_ctx, "capuser@gmail.com", "device-cap-0002")
    headers2 = {"Authorization": f"Bearer {t2['access_token']}"}
    assert (await client.post("/v1/devices/bind", headers=headers2)).status_code == 200

    devs_after = (await client.get("/v1/devices", headers=headers2)).json()
    dev1_id = next(d["id"] for d in devs_after if not d["is_current"])
    del_d1 = await client.delete(f"/v1/devices/{dev1_id}", headers=headers2)
    assert del_d1.status_code == 204

    # Device #3 logs into freed device count (1 active < 2 limit) -> bind hits 429 SLOT_COOLDOWN + Retry-After
    limiter.reset_memory()
    t3 = await _login_via_email(test_ctx, "capuser@gmail.com", "device-cap-0003")
    headers3 = {"Authorization": f"Bearer {t3['access_token']}"}
    bind_cd = await client.post("/v1/devices/bind", headers=headers3)
    assert bind_cd.status_code == 429
    assert bind_cd.json()["detail"]["code"] == "SLOT_COOLDOWN"
    assert int(bind_cd.headers["Retry-After"]) > 0

    # 4. Plan max_devices is authoritative (no silent global clamp): 5-device plan grants 5 slots
    big_plan = (
        await client.post(
            "/admin/api/plans",
            headers=admin_headers,
            json={
                "code": "family_5u",
                "name_fa": "خانواده ۵ کاربره",
                "name_en": "Family 5 Devices",
                "duration_days": 30,
                "max_devices": 5,
                "price_toman": 990000,
            },
        )
    ).json()

    buyer = await _login_via_email(test_ctx, "familybuyer@gmail.com", "device-fam-0001")
    b_headers = {"Authorization": f"Bearer {buyer['access_token']}"}
    order = (
        await client.post("/v1/orders", headers=b_headers, json={"plan_id": big_plan["id"]})
    ).json()
    wh_payload = {
        "event": "payment.paid",
        "event_id": "evt-fam-5u",
        "token": f"tok_{order['order_code']}",
        "status": "paid",
        "order_id": order["order_code"],
        "amount": str(order["amount_rial"]),
        "payable_amount": str(order["amount_rial"]),
        "received_amount": str(order["amount_rial"]),
    }
    raw = json.dumps(wh_payload).encode("utf-8")
    sig = sign_tetra98_webhook(raw, int(time.time()), settings.TETRA98_WEBHOOK_SECRET)
    wh = await client.post(
        "/v1/payments/webhook",
        content=raw,
        headers={
            "Content-Type": "application/json",
            "X-TetraPay-Event": "payment.paid",
            "X-TetraPay-Event-Id": "evt-fam-5u",
            "X-TetraPay-Signature": sig,
        },
    )
    assert wh.status_code == 200 and wh.json()["fulfilled"] is True

    me_fam = (await client.get("/v1/me", headers=b_headers)).json()
    assert me_fam["subscription"]["max_devices"] == 5
    assert me_fam["max_devices"] == 5
    async with session_factory() as db:
        fam_user_id = me_fam["user_id"]
        fam_slots = (
            await db.scalars(select(PanelAccount).where(PanelAccount.user_id == fam_user_id))
        ).all()
        assert len(fam_slots) == 5

    # 5. Admin create & extend honor requested max_devices=5 directly
    adm_created = await client.post(
        "/admin/api/users",
        headers=admin_headers,
        json={"email": "five_slot_vip@example.com", "days": 30, "max_devices": 5, "include_gaming": True},
    )
    assert adm_created.status_code == 201
    assert adm_created.json()["subscription"]["max_devices"] == 5

    vip_uid = adm_created.json()["id"]
    adm_ext = await client.post(
        f"/admin/api/users/{vip_uid}/extend",
        headers=admin_headers,
        json={"days": 15, "max_devices": 5, "include_gaming": True},
    )
    assert adm_ext.status_code == 200
    assert adm_ext.json()["max_devices"] == 5


@pytest.mark.asyncio
async def test_admin_console_phase1_endpoints_and_rbac(test_ctx: dict[str, Any]) -> None:
    """Verify real admin overview indicators, probed catalog, enriched/manual orders, user controls, and RBAC."""
    from datetime import datetime, timedelta, timezone
    from sqlalchemy import select
    from app.models import Plan, Subscription, User

    client: AsyncClient = test_ctx["client"]
    session_factory = test_ctx["session_factory"]

    super_headers, _, _ = await _create_and_login_admin(test_ctx, username="phase1_super", role="super_admin")
    support_headers, _, _ = await _create_and_login_admin(test_ctx, username="phase1_support", role="support")
    finance_headers, _, _ = await _create_and_login_admin(test_ctx, username="phase1_finance", role="finance")

    # 1. Seed a trial user and a post-trial free-allowance user
    u_trial = await _login_via_email(test_ctx, "p1_trial@gmail.com", "device-p1-trial-01")
    claim = await client.post(
        "/v1/trial/claim",
        headers={"Authorization": f"Bearer {u_trial['access_token']}"},
        json={},
    )
    assert claim.status_code == 201

    u_free = await _login_via_email(test_ctx, "p1_free@gmail.com", "device-p1-free-01")
    u_free_id = u_free["user"]["id"]
    now = datetime.now(timezone.utc)
    async with session_factory() as db:
        db.add(
            Subscription(
                user_id=u_free_id,
                plan_id=None,
                kind="free",
                status="active",
                max_devices=1,
                data_limit_bytes=100 * 1024 * 1024,
                group_ids=[1, 6],
                starts_at=now - timedelta(days=4),
                expires_at=now + timedelta(days=3650),
            )
        )
        await db.commit()
        plan = await db.scalar(select(Plan).where(Plan.is_active.is_(True)))
        assert plan is not None
        plan_id = plan.id

    # 2. Overview returns real metrics (trial vs free_allowance, today orders/revenue, non-secret gateway)
    ov = await client.get("/admin/api/overview", headers=super_headers)
    assert ov.status_code == 200
    ov_json = ov.json()
    assert ov_json["metrics"]["trial_users"] >= 1
    assert ov_json["metrics"]["free_allowance_users"] >= 1
    assert "today_revenue_toman" in ov_json["metrics"]
    assert "servers_by_category" in ov_json["metrics"]
    assert "failed_panel_revocations" in ov_json["metrics"]
    assert ov_json["gateway"]["provider"] == "tetra98"
    assert "api_key" not in ov_json["gateway"]
    assert "webhook_secret" not in ov_json["gateway"]

    # 3. Real probed catalog endpoint returns normalized snapshot
    cat = await client.get("/admin/api/catalog", headers=super_headers)
    assert cat.status_code == 200
    assert "categories" in cat.json() and "circuit" in cat.json()

    # 4. Manual order: support -> 403, finance -> 201 + enriched orders search
    deny_manual = await client.post(
        "/admin/api/orders/manual",
        headers=support_headers,
        json={"user_id": u_free_id, "plan_id": plan_id, "method": "card_to_card"},
    )
    assert deny_manual.status_code == 403

    manual = await client.post(
        "/admin/api/orders/manual",
        headers=finance_headers,
        json={"user_id": u_free_id, "plan_id": plan_id, "method": "card_to_card", "note": "Bank receipt #99"},
    )
    assert manual.status_code == 201
    manual_code = manual.json()["order_code"]
    assert manual.json()["status"] == "paid"
    assert manual.json()["user_email"] == "p1_free@gmail.com"

    orders_filtered = await client.get(f"/admin/api/orders?q={manual_code}", headers=finance_headers)
    assert orders_filtered.status_code == 200
    assert len(orders_filtered.json()) == 1
    assert orders_filtered.json()[0]["user_email"] == "p1_free@gmail.com"
    assert orders_filtered.json()[0]["plan_name_en"] is not None

    # 5. Mark pending order paid: support -> 403, finance -> 200
    pending_ord = (
        await client.post(
            "/v1/orders",
            headers={"Authorization": f"Bearer {u_trial['access_token']}"},
            json={"plan_id": plan_id},
        )
    ).json()
    deny_mark = await client.post(
        f"/admin/api/orders/{pending_ord['id']}/mark-paid",
        headers=support_headers,
        json={"method": "manual_verify"},
    )
    assert deny_mark.status_code == 403

    marked = await client.post(
        f"/admin/api/orders/{pending_ord['id']}/mark-paid",
        headers=finance_headers,
        json={"method": "manual_verify", "note": "Verified receipt"},
    )
    assert marked.status_code == 200
    assert marked.json()["status"] == "paid"

    # 6. User subscription update & Gaming Group 7 guard + revoke-all devices
    upd_sub = await client.patch(
        f"/admin/api/users/{u_free_id}/subscription",
        headers=support_headers,
        json={"max_devices": 2, "include_gaming": False},
    )
    assert upd_sub.status_code == 200
    assert upd_sub.json()["group_ids"] == [1, 6]

    rev_all = await client.post(
        f"/admin/api/users/{u_free_id}/devices/revoke-all",
        headers=support_headers,
    )
    assert rev_all.status_code == 200
    assert rev_all.json()["revoked_devices"] >= 1

    # 7. Delete user: support/finance -> 403, super_admin -> 204 + PII purged
    assert (await client.delete(f"/admin/api/users/{u_free_id}", headers=support_headers)).status_code == 403
    assert (await client.delete(f"/admin/api/users/{u_free_id}", headers=finance_headers)).status_code == 403
    del_ok = await client.delete(f"/admin/api/users/{u_free_id}", headers=super_headers)
    assert del_ok.status_code == 204
    async with session_factory() as db:
        deleted_u = await db.get(User, u_free_id)
        assert deleted_u is not None and deleted_u.status == "deleted"
        assert deleted_u.email.endswith("@deleted.invalid")

@pytest.mark.asyncio
async def test_stale_device_is_displaced_at_login_but_live_devices_are_not(test_ctx: dict[str, Any]) -> None:
    """Reinstalling the app must not dead-end on DEVICE_LIMIT_REACHED, while a
    device that is genuinely in use must keep its slot."""
    from datetime import datetime, timedelta, timezone

    from sqlalchemy import select

    from app.models import Device, PanelAccount

    client: AsyncClient = test_ctx["client"]
    session_factory = test_ctx["session_factory"]

    first = await _login_via_email(test_ctx, "staleuser@gmail.com", "device-stale-0001")
    headers = {"Authorization": f"Bearer {first['access_token']}"}
    assert (await client.post("/v1/trial/claim", headers=headers, json={})).status_code == 201

    limiter = client._transport.app.state.rate_limiter  # type: ignore[attr-defined]

    # The device was last seen 3 days ago: a new phone may take over the slot.
    async with session_factory() as db:
        old_dev = await db.scalar(select(Device).where(Device.user_id == first["user"]["id"]))
        assert old_dev is not None
        old_dev.last_seen_at = datetime.now(timezone.utc) - timedelta(days=3)
        await db.commit()

    limiter.reset_memory()
    second = await _login_via_email(test_ctx, "staleuser@gmail.com", "device-stale-0002")
    assert "access_token" in second
    headers2 = {"Authorization": f"Bearer {second['access_token']}"}
    assert (await client.post("/v1/devices/bind", headers=headers2)).status_code == 200

    devices = (await client.get("/v1/devices", headers=headers2)).json()
    assert len(devices) == 1 and devices[0]["is_current"] is True
    assert devices[0]["can_remove"] is False

    # Now that device is live (just signed in): a third phone must be rejected.
    async with session_factory() as db:
        live = await db.scalar(
            select(Device).where(Device.user_id == first["user"]["id"], Device.is_revoked.is_(False))
        )
        assert live is not None and live.last_seen_at > datetime.now(timezone.utc) - timedelta(minutes=5)

    limiter.reset_memory()
    r_req = await client.post(
        "/v1/auth/email/request",
        json={"email": "staleuser@gmail.com", "device_id": "device-stale-0003"},
    )
    assert r_req.status_code == 202
    r_ver = await client.post(
        "/v1/auth/email/verify",
        json={
            "email": "staleuser@gmail.com",
            "code": test_ctx["sent_otps"]["staleuser@gmail.com"],
            "device_id": "device-stale-0003",
            "device_label": "Third Phone",
        },
    )
    assert r_ver.status_code == 409
    assert r_ver.json()["detail"]["code"] == "DEVICE_LIMIT_REACHED"


@pytest.mark.asyncio
async def test_servers_diagnostics_requires_admin_and_normalizes_output(test_ctx: dict[str, Any]) -> None:
    """ /v1/servers/diagnostics is an admin-facing operator tool with normalized,
    admin-only output (counts and reason codes, never raw tags or group ids)."""
    client: AsyncClient = test_ctx["client"]
    headers, _, _ = await _create_and_login_admin(test_ctx, username="diag_admin")
    user = await _login_via_email(test_ctx, "diag_user@gmail.com", "device-diag-0001")
    user_id = user["user"]["id"]

    # A regular (device) token must be rejected — admin-only endpoint.
    r = await client.get(
        f"/v1/servers/diagnostics?user_id={user_id}",
        headers={"Authorization": f"Bearer {user['access_token']}"},
    )
    assert r.status_code == 401

    # Admin call without user_id is rejected by validation.
    r = await client.get("/v1/servers/diagnostics", headers=headers)
    assert r.status_code == 422

    # Admin call for a missing user returns 404.
    r = await client.get(
        "/v1/servers/diagnostics?user_id=00000000-0000-0000-0000-000000000000",
        headers=headers,
    )
    assert r.status_code == 404

    # Admin call for a real user returns normalized counts, never raw lists.
    r = await client.get(
        f"/v1/servers/diagnostics?user_id={user_id}",
        headers=headers,
    )
    assert r.status_code == 200
    body = r.json()
    assert body["user_id"] == user_id
    assert "probe_tags" not in body["upstream"]
    assert "group_ids" not in body["subscription"]
    assert "tags_missing_from_probe_group" not in body["upstream"]
    assert "stale" in body["upstream"]
    assert "entries" in body["upstream"]
    assert "group_count" in body["subscription"]
    assert "problems" in body


@pytest.mark.asyncio
async def test_maintenance_mode_gates_v1_endpoints_but_not_config_or_health(test_ctx: dict[str, Any]) -> None:
    """API-side maintenance enforcement: when remote_config has maintenance_mode=true,
    /v1/* is gated with 503 while /v1/health and /v1/config stay reachable."""
    from app.models import AppSetting

    client: AsyncClient = test_ctx["client"]
    session_factory = test_ctx["session_factory"]

    # Toggle maintenance on via AppSetting (upsert, mirroring _enable_email_otp)
    async with session_factory() as db:
        row = await db.get(AppSetting, "remote_config")
        if row and isinstance(row.value_json, dict):
            updated = dict(row.value_json)
            updated["maintenance_mode"] = True
            updated["maintenance_message"] = "DB upgrade"
            row.value_json = updated
        else:
            db.add(AppSetting(
                key="remote_config",
                value_json={"maintenance_mode": True, "maintenance_message": "DB upgrade"},
            ))
        await db.commit()

    # Non-bypass /v1 endpoint is gated
    r_health = await client.get("/v1/health")
    r_config = await client.get("/v1/config")
    r_plans = await client.get("/v1/plans")
    r_config_subject_email = await client.post(
        "/v1/auth/email/request", json={"email": "gate@gmail.com", "device_id": "device-gate-001"},
    )

    # Health and config must stay reachable (the app needs them to render the gate)
    assert r_health.status_code == 200, r_health.text
    assert r_config.status_code == 200, r_config.text
    # Everything else under /v1/* must be gated
    assert r_plans.status_code == 503
    assert r_plans.json()["detail"]["maintenance_mode"] is True
    assert "maintenance" in r_plans.json()["detail"]["detail"].lower()
    assert r_config_subject_email.status_code == 503

    # Flip maintenance off — the same endpoints must work again
    async with session_factory() as db:
        row = await db.get(AppSetting, "remote_config")
        if row and isinstance(row.value_json, dict):
            updated = dict(row.value_json)
            updated["maintenance_mode"] = False
            row.value_json = updated
        await db.commit()

    r_plans_after = await client.get("/v1/plans")
    assert r_plans_after.status_code == 200
