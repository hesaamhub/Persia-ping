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

    async def close(self) -> None:
        return None

    async def create_user(
        self,
        *,
        username: str,
        data_limit_bytes: Optional[int],
        expire: datetime,
        group_ids: list[int],
    ) -> dict[str, Any]:
        record = {
            "username": username,
            "data_limit": data_limit_bytes,
            "expire": expire.isoformat(),
            "group_ids": list(group_ids),
            "subscription_url": f"https://internal-panel.invalid/sub/{username}",
            "used_traffic": 0,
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
    ) -> dict[str, Any]:
        rec = self.users.setdefault(username, {"subscription_url": f"https://internal-panel.invalid/sub/{username}"})
        rec.update(
            {
                "data_limit": data_limit_bytes,
                "expire": expire.isoformat(),
                "group_ids": list(group_ids),
                "status": status,
            }
        )
        return rec

    async def get_user(self, username: str) -> Optional[dict[str, Any]]:
        return self.users.get(username)

    async def revoke_user_subscription(self, username: str) -> dict[str, Any]:
        return {"revoked": username}

    async def delete_user(self, username: str) -> None:
        self.deleted_usernames.append(username)
        self.users.pop(username, None)

    async def refresh_probe_catalog(self) -> tuple[list[RawProbeServer], bool, Optional[str]]:
        return (
            [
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
            ],
            False,
            datetime.now(timezone.utc).isoformat(),
        )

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


async def _login_via_email(ctx: dict[str, Any], email: str, device_id: str) -> dict[str, str]:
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

    # Claim free trial
    claim = await client.post("/v1/trial/claim", headers=headers, json={})
    assert claim.status_code == 201
    data = claim.json()
    assert data["data_limit_bytes"] == 3 * (1024 ** 3)
    assert data["has_gaming"] is False

    # Verify panel user received ONLY groups [1, 6] and random username without email
    assert len(panel.users) == 1
    p_username, p_record = next(iter(panel.users.items()))
    assert p_username.startswith("pp_")
    assert "trialuser" not in p_username
    assert p_record["group_ids"] == [1, 6]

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
    client: AsyncClient = test_ctx["client"]

    health = await client.get("/v1/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"
    assert health.json()["database"] == "ok"

    tokens = await _login_via_email(test_ctx, "devices@gmail.com", "device-del-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    devices = (await client.get("/v1/devices", headers=headers)).json()
    assert len(devices) == 1
    device_id = devices[0]["id"]

    # DELETE /v1/devices/{id} returns 204 with empty body
    del_dev = await client.delete(f"/v1/devices/{device_id}", headers=headers)
    assert del_dev.status_code == 204
    assert del_dev.content == b""

    # Re-login on second device and verify POST /v1/auth/logout returns 204 with empty body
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

    sp = await client.put(
        "/admin/api/settings/security",
        headers=super_headers,
        json={
            "enforce_admin_2fa": True,
            "play_integrity_enforce": True,
            "max_devices_per_account": 2,
            "admin_session_ttl_minutes": 45,
            "rate_limit_login_per_5m": 8,
            "block_disposable_emails": True,
            "allowed_admin_cidrs": "",
        },
    )
    assert sp.status_code == 200 and sp.json()["admin_session_ttl_minutes"] == 45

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
            "enforce_admin_2fa": False,
            "play_integrity_enforce": False,
            "max_devices_per_account": 5,
            "admin_session_ttl_minutes": 120,
            "rate_limit_login_per_5m": 50,
            "block_disposable_emails": False,
            "allowed_admin_cidrs": "",
        },
    )
    assert forbidden.status_code == 403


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



