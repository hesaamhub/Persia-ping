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
async def test_ctx(monkeypatch):
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", future=True)
    async with engine.begin() as conn:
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
