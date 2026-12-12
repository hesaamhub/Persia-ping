"""Regression tests: late payments on expired orders and panel outages during fulfillment."""
from __future__ import annotations

import json
import time
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import update

from app.models import Order
from app.services.tetra98_crypto import sign_tetra98_webhook
from tests.test_api_integration import _login_via_email, test_ctx  # noqa: F401  (fixture re-use)


def _hdr(tokens):
    return {"Authorization": f"Bearer {tokens['access_token']}"}


async def _new_order(ctx, email, device):
    c = ctx["client"]
    tok = await _login_via_email(ctx, email, device)
    plan = (await c.get("/v1/plans")).json()[0]
    order = (await c.post("/v1/orders", headers=_hdr(tok), json={"plan_id": plan["id"]})).json()
    return tok, order


async def _set_order(ctx, order, **values):
    async with ctx["session_factory"]() as db:
        await db.execute(update(Order).where(Order.order_code == order["order_code"]).values(**values))
        await db.commit()


def _signed_webhook(ctx, order, event_id):
    payload = {
        "event": "payment.paid", "event_id": event_id, "token": f"tok_{order['order_code']}",
        "status": "paid", "order_id": order["order_code"], "amount": str(order["amount_rial"]),
        "payable_amount": str(order["amount_rial"]), "received_amount": str(order["amount_rial"]),
        "method": "online",
    }
    raw = json.dumps(payload).encode()
    sig = sign_tetra98_webhook(raw, int(time.time()), ctx["settings"].TETRA98_WEBHOOK_SECRET)
    return raw, {
        "Content-Type": "application/json", "X-TetraPay-Event": "payment.paid",
        "X-TetraPay-Event-Id": event_id, "X-TetraPay-Signature": sig,
    }


@pytest.mark.asyncio
async def test_webhook_for_locally_expired_order_is_fulfilled(test_ctx):
    c = test_ctx["client"]
    tok, order = await _new_order(test_ctx, "late@gmail.com", "device-late-00001")
    await _set_order(test_ctx, order, status="expired")

    raw, headers = _signed_webhook(test_ctx, order, "evt-late-1")
    r = await c.post("/v1/payments/webhook", content=raw, headers=headers)
    assert r.status_code == 200 and r.json()["fulfilled"] is True

    me = (await c.get("/v1/me", headers=_hdr(tok))).json()
    assert me["subscription"] is not None and me["subscription"]["kind"] == "paid"
    st = (await c.get(f"/v1/orders/{order['id']}", headers=_hdr(tok))).json()
    assert st["status"] == "paid"


@pytest.mark.asyncio
async def test_polling_recovers_recently_expired_paid_order(test_ctx):
    c = test_ctx["client"]
    tok, order = await _new_order(test_ctx, "poll@gmail.com", "device-poll-00001")
    await _set_order(test_ctx, order, status="expired",
                     expires_at=datetime.now(timezone.utc) - timedelta(hours=1))
    st = (await c.get(f"/v1/orders/{order['id']}", headers=_hdr(tok))).json()
    assert st["status"] == "paid"


@pytest.mark.asyncio
async def test_polling_ignores_orders_expired_beyond_grace(test_ctx):
    c = test_ctx["client"]
    tok, order = await _new_order(test_ctx, "old@gmail.com", "device-old-000001")
    await _set_order(test_ctx, order, status="expired",
                     expires_at=datetime.now(timezone.utc) - timedelta(days=3))
    st = (await c.get(f"/v1/orders/{order['id']}", headers=_hdr(tok))).json()
    assert st["status"] == "expired"


@pytest.mark.asyncio
async def test_callback_during_panel_outage_redirects_pending_then_recovers(test_ctx):
    c, panel = test_ctx["client"], test_ctx["panel"]
    tok, order = await _new_order(test_ctx, "paneldown@gmail.com", "device-pdown-0001")

    async def boom(**_kw):
        raise RuntimeError("panel down")

    panel.create_user = boom  # type: ignore[assignment]
    r = await c.get(f"/v1/payments/callback?token=tok_{order['order_code']}")
    assert r.status_code == 302 and "state=pending" in r.headers["location"]

    # polling while the panel is still down must not 500 either
    st = await c.get(f"/v1/orders/{order['id']}", headers=_hdr(tok))
    assert st.status_code == 200 and st.json()["status"] == "pending"

    del panel.create_user  # panel is back
    r = await c.get(f"/v1/payments/callback?token=tok_{order['order_code']}")
    assert r.status_code == 302 and "state=paid" in r.headers["location"]
    me = (await c.get("/v1/me", headers=_hdr(tok))).json()
    assert me["subscription"] is not None
