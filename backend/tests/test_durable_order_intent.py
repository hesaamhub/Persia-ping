"""Durable-intent tests for the #9 payment-order finding.

Covers the order contract added by the durable-intent redesign:
- the pending order row is committed durably BEFORE the gateway call;
- a lost gateway response / failure never destroys the intent — a retry
  with the same idempotency key resumes on the SAME row;
- concurrent requests for the same order serialize (one gateway payment);
- a lost create response is still recovered by the signed webhook
  (backfill + idempotent fulfillment — never two deliveries/subscriptions);
- stale unprovisioned pending orders expire.
"""

from __future__ import annotations

import asyncio
import json
import time
from datetime import datetime, timedelta, timezone
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Order, Plan, User
from app.services.tetra98_crypto import sign_tetra98_webhook
from tests.test_api_integration import _login_via_email, test_ctx  # noqa: F401


async def _orders_for_key(ctx: dict[str, Any], key: str) -> list[Order]:
    async with ctx["session_factory"]() as db:
        return list((await db.scalars(select(Order).where(Order.idempotency_key == key))).all())


@pytest.mark.asyncio
async def test_gateway_failure_leaves_durable_intent_and_retry_reuses_same_row(
    test_ctx: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    client: AsyncClient = test_ctx["client"]
    gateway = test_ctx["gateway"]

    async def failing_create(**kwargs: Any) -> Any:
        raise RuntimeError("connection reset while creating payment")

    monkeypatch.setattr(gateway, "create_payment", failing_create)

    tokens = await _login_via_email(test_ctx, "intent-retry@gmail.com", "device-intent-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    plans = (await client.get("/v1/plans")).json()
    plan = plans[0]

    r1 = await client.post(
        "/v1/orders",
        headers={**headers, "Idempotency-Key": "intent-retry-key-001"},
        json={"plan_id": plan["id"]},
    )
    assert r1.status_code == 502

    # The intent row is durable — pending, committed, gateway_token=None
    orders = await _orders_for_key(test_ctx, "intent-retry-key-001")
    assert len(orders) == 1
    assert orders[0].status == "pending"
    assert orders[0].gateway_token is None
    intent_id = str(orders[0].id)
    intent_code = str(orders[0].order_code)

    # Retry with the same idempotency key — reuses the SAME row, does not create a
    # duplicate intent, and does NOT re-call the gateway (it may already hold the
    # payment). The order stays pending until the signed webhook finalizes it.
    r2 = await client.post(
        "/v1/orders",
        headers={**headers, "Idempotency-Key": "intent-retry-key-001"},
        json={"plan_id": plan["id"]},
    )
    assert r2.status_code == 201
    assert r2.json()["id"] == intent_id
    assert r2.json()["order_code"] == intent_code
    assert r2.json()["payment_url"] is None

    assert len(await _orders_for_key(test_ctx, "intent-retry-key-001")) == 1

    # A DIFFERENT key for the same plan with an unprovisioned intent must resume
    # the same row too — never a second order, and crucially never a second
    # gateway payment.
    r3 = await client.post(
        "/v1/orders",
        headers={**headers, "Idempotency-Key": "intent-retry-key-other"},
        json={"plan_id": plan["id"]},
    )
    assert r3.status_code == 201
    assert r3.json()["id"] == intent_id
    assert r3.json()["order_code"] == intent_code

    # Total orders for this user+plan in the DB still exactly one
    async with test_ctx["session_factory"]() as db:
        same_plan_orders = list((await db.scalars(
            select(Order).where(Order.plan_id == plan["id"])
        )).all())
        assert len(same_plan_orders) == 1


@pytest.mark.asyncio
async def test_two_concurrent_requests_same_key_create_one_gateway_payment(test_ctx: dict[str, Any]) -> None:
    client: AsyncClient = test_ctx["client"]
    gateway = test_ctx["gateway"]

    tokens = await _login_via_email(test_ctx, "concurrent-intent@gmail.com", "device-conc-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    plans = (await client.get("/v1/plans")).json()
    plan = plans[0]

    # Two concurrent requests with the same idempotency key, same plan.
    r_a, r_b = await asyncio.gather(
        client.post(
            "/v1/orders",
            headers={**headers, "Idempotency-Key": "conc-key-001"},
            json={"plan_id": plan["id"]},
        ),
        client.post(
            "/v1/orders",
            headers={**headers, "Idempotency-Key": "conc-key-001"},
            json={"plan_id": plan["id"]},
        ),
    )

    assert r_a.status_code == 201, r_a.json()
    assert r_b.status_code == 201, r_b.json()
    assert r_a.json()["id"] == r_b.json()["id"]
    assert r_a.json()["order_code"] == r_b.json()["order_code"]

    payments_for_order = [p for p in gateway.payments.values() if p["order_id"] == r_a.json()["order_code"]]
    assert len(payments_for_order) == 1


@pytest.mark.asyncio
async def test_webhook_attaches_payment_lost_during_create(test_ctx: dict[str, Any], monkeypatch: pytest.MonkeyPatch) -> None:
    """Lost-response case: gateway created the payment but the response never arrived.

    The signed webhook then carries (order_id, token) and must attach to the durable
    intent — exactly once, never double-activating the subscription.
    """
    client: AsyncClient = test_ctx["client"]
    gateway = test_ctx["gateway"]
    settings = test_ctx["settings"]
    session_factory = test_ctx["session_factory"]

    async def failing_create(**kwargs: Any) -> Any:
        raise RuntimeError("connection reset while creating payment")

    monkeypatch.setattr(gateway, "create_payment", failing_create)

    tokens = await _login_via_email(test_ctx, "lost-response@gmail.com", "device-lost-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    plans = (await client.get("/v1/plans")).json()
    plan = plans[0]

    r1 = await client.post(
        "/v1/orders",
        headers={**headers, "Idempotency-Key": "lost-key-001"},
        json={"plan_id": plan["id"]},
    )
    assert r1.status_code == 502

    async with session_factory() as db:
        orders = list((await db.scalars(select(Order).where(Order.idempotency_key == "lost-key-001"))).all())
        assert len(orders) == 1
        intent = orders[0]
        intent_id = str(intent.id)
        order_code = str(intent.order_code)
        amount_rial = int(intent.amount_rial)

    # The gateway created the payment (we just never saw the response). Its signed
    # webhook arrives later with the token it issued.
    wh_payload = {
        "event": "payment.paid",
        "event_id": "evt-lost-response-001",
        "token": "tok_lost_response_001",
        "status": "paid",
        "order_id": order_code,
        "amount": str(amount_rial),
        "payable_amount": str(amount_rial),
        "received_amount": str(amount_rial),
        "method": "online",
        "masked_card": "603799******7893",
    }
    raw = json.dumps(wh_payload).encode("utf-8")
    sig = sign_tetra98_webhook(raw, int(time.time()), settings.TETRA98_WEBHOOK_SECRET)
    wh_headers = {
        "Content-Type": "application/json",
        "X-TetraPay-Event": "payment.paid",
        "X-TetraPay-Event-Id": "evt-lost-response-001",
        "X-TetraPay-Signature": sig,
    }

    wh1 = await client.post("/v1/payments/webhook", content=raw, headers=wh_headers)
    assert wh1.status_code == 200, wh1.json()
    assert wh1.json()["fulfilled"] is True

    # The durable intent is now attached — backfilled token, status paid
    async with session_factory() as db:
        order = await db.get(Order, intent_id)
        assert order is not None
        assert order.status == "paid"
        assert order.gateway_token == "tok_lost_response_001"

    # Subscription activated exactly once — duplicate webhook is a no-op
    wh2 = await client.post("/v1/payments/webhook", content=raw, headers=wh_headers)
    assert wh2.status_code == 200
    assert wh2.json()["fulfilled"] is False

    async with session_factory() as db:
        from app.models import Subscription

        user = await db.scalar(select(User).where(User.id == (await db.get(Order, intent_id)).user_id))
        assert user is not None
        subs = list((await db.scalars(select(Subscription).where(Subscription.user_id == user.id, Subscription.kind == "paid"))).all())
        assert len(subs) == 1

    me = (await client.get("/v1/me", headers=headers)).json()
    # days_left is floored by whole days from now, so a fresh 30-day plan may read as 29
    assert me["subscription"]["days_left"] >= plan["duration_days"] - 1


@pytest.mark.asyncio
async def test_stale_unprovisioned_intent_expires_lazily(test_ctx: dict[str, Any]) -> None:
    """Old pending orders without a gateway token must expire (lazy expiry on read)."""
    client: AsyncClient = test_ctx["client"]
    session_factory = test_ctx["session_factory"]

    tokens = await _login_via_email(test_ctx, "stale-intent@gmail.com", "device-stale-0001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    plans = (await client.get("/v1/plans")).json()
    plan = plans[0]

    async with session_factory() as db:
        user = await db.scalar(select(User).where(User.email == "stale-intent@gmail.com"))
        assert user is not None
        stale = Order(
            order_code="stale-intent-0001",
            user_id=user.id,
            plan_id=plan["id"],
            idempotency_key="stale-key-001",
            amount_toman=1000,
            amount_rial=10000,
            status="pending",
            gateway_provider="tetra98",
            gateway_token=None,
            payment_url=None,
            expires_at=datetime.now(timezone.utc) - timedelta(minutes=1),
        )
        db.add(stale)
        await db.commit()
        stale_id = str(stale.id)

    resp = await client.get(f"/v1/orders/{stale_id}", headers=headers)
    assert resp.status_code == 200, resp.json()
    assert resp.json()["status"] == "expired"
    assert resp.json()["payment_url"] is None

    async with session_factory() as db:
        order = await db.get(Order, stale_id)
        assert order is not None
        assert order.status == "expired"
