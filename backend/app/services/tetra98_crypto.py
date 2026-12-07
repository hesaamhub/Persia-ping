from __future__ import annotations

import hashlib
import hmac
import time
from typing import Any, Optional


def parse_tetra98_signature(signature_header: str) -> tuple[Optional[int], Optional[str]]:
    """
    Parse Tetra98 v1 webhook header: X-TetraPay-Signature: t=<unix>,v1=<hex>
    """
    if not signature_header:
        return None, None
    t_val: Optional[int] = None
    v1_val: Optional[str] = None
    for part in signature_header.split(","):
        if "=" not in part:
            continue
        k, v = part.split("=", 1)
        k = k.strip()
        v = v.strip()
        if k == "t" and v.isdigit():
            t_val = int(v)
        elif k == "v1" and v:
            v1_val = v.lower()
    return t_val, v1_val


def sign_tetra98_webhook(raw_body: bytes, timestamp: int, webhook_secret: str) -> str:
    """Generate an official Tetra98 v1 X-TetraPay-Signature header value (used in tests)."""
    signed_payload = f"{timestamp}.".encode("utf-8") + raw_body
    digest = hmac.new(webhook_secret.encode("utf-8"), signed_payload, hashlib.sha256).hexdigest()
    return f"t={timestamp},v1={digest}"


def verify_tetra98_webhook_signature(
    *,
    raw_body: bytes,
    signature_header: str,
    webhook_secret: str,
    now_ts: Optional[int] = None,
    max_age_seconds: int = 300,
) -> bool:
    """
    Verify Tetra98 v1 webhook signature per official specification:
    - Format: t=<unix>,v1=<hmac_sha256_hex>
    - Signed message: f"{t}.".encode() + raw_body (exact raw bytes before JSON decode)
    - Replay protection: abs(now - t) <= 300 seconds (5 minutes)
    - Constant-time comparison via hmac.compare_digest
    """
    if not webhook_secret or not signature_header:
        return False

    timestamp, v1 = parse_tetra98_signature(signature_header)
    if timestamp is None or v1 is None:
        return False

    current_ts = int(now_ts if now_ts is not None else time.time())
    if abs(current_ts - timestamp) > max_age_seconds:
        return False

    signed_payload = f"{timestamp}.".encode("utf-8") + raw_body
    expected = hmac.new(webhook_secret.encode("utf-8"), signed_payload, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, v1)


def validate_tetra98_settlement(
    *,
    payload: dict[str, Any],
    expected_order_code: str,
    expected_amount_rial: int,
    allow_sandbox: bool,
    sandbox_header: Optional[str] = None,
) -> tuple[bool, str]:
    """
    Validate Tetra98 verify/webhook payload strictly before fulfilling an order:
    - Rejects sandbox events in production
    - Checks status == "paid"
    - Checks order_id matches our order_code
    - Checks amount (Rials numeric string) matches expected_amount_rial
    - Rejects partial/underpaid settlements (received_amount < payable_amount or partial=True)
    """
    is_sandbox_event = bool(payload.get("sandbox")) or str(sandbox_header or "").lower() == "true"
    if is_sandbox_event and not allow_sandbox:
        return False, "sandbox_event_rejected_in_production"

    status = str(payload.get("status", "")).lower().strip()
    if status != "paid":
        return False, f"status_not_paid:{status or 'unknown'}"

    if payload.get("partial") is True:
        return False, "partial_payment_rejected"

    order_id = str(payload.get("order_id", "")).strip()
    if order_id != expected_order_code:
        return False, "order_id_mismatch"

    try:
        paid_order_amount = int(str(payload.get("amount", "")).strip())
    except ValueError:
        return False, "invalid_amount_format"

    if paid_order_amount != int(expected_amount_rial):
        return False, "amount_mismatch"

    # Verify received_amount >= payable_amount when both are returned
    payable_raw = payload.get("payable_amount")
    received_raw = payload.get("received_amount")
    if payable_raw is not None and received_raw is not None:
        try:
            if int(str(received_raw)) < int(str(payable_raw)):
                return False, "underpaid_received_amount"
        except ValueError:
            return False, "invalid_received_amount"

    return True, "ok"
