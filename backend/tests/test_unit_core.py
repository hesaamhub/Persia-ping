from __future__ import annotations

import json
import sys
import time
import unittest
from pathlib import Path

# Allow running directly via `python3 -m unittest discover -s backend/tests -p "test_unit_*.py"`
BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.client_ip import resolve_client_ip
from app.core.logging import redact_sensitive_text
from app.core.security_primitives import (
    compute_risk_score,
    compute_totp_code,
    generate_order_code,
    generate_otp_code,
    generate_panel_username,
    generate_totp_secret,
    hash_otp_code,
    hash_password,
    is_disposable_email,
    verify_otp_code,
    verify_password,
    verify_totp_code,
)
from app.services.circuit_breaker import CircuitBreaker, CircuitBreakerOpenError, CircuitState
from app.services.normalizer import (
    DEFAULT_RULE_SPECS,
    IRAN_FLAG,
    IRAN_SUBTITLE_EN,
    IRAN_SUBTITLE_FA,
    RawProbeServer,
    compute_catalog_etag,
    extract_proxy_entries,
    normalize_server_catalog,
    stable_server_id,
)
from app.services.tetra98_crypto import (
    sign_tetra98_webhook,
    validate_tetra98_settlement,
    verify_tetra98_webhook_signature,
)


class TestNormalizerAndCategories(unittest.TestCase):
    def test_iran_flag_removed_and_echvpn_fun_words_stripped(self) -> None:
        raw = [
            RawProbeServer(
                group_id=1,
                section="outbounds",
                raw_entry={"tag": "🇳🇱🇮🇷 Amsterdam Crown echVPN", "type": "vless", "server": "1.2.3.4"},
            ),
            RawProbeServer(
                group_id=1,
                section="outbounds",
                raw_entry={"tag": "🇩🇪🇮🇷 Frankfurt Hummus echVPN", "type": "vless", "server": "1.2.3.5"},
            ),
            RawProbeServer(
                group_id=6,
                section="outbounds",
                raw_entry={"tag": "🇮🇷 Tehran Hummus echVPN", "type": "vless", "server": "5.6.7.8"},
            ),
            RawProbeServer(
                group_id=7,
                section="endpoints",
                raw_entry={"tag": "🇩🇪 Frankfurt Gaming Pro", "type": "wireguard", "peers": []},
            ),
        ]

        catalog = normalize_server_catalog(raw, rules=DEFAULT_RULE_SPECS)
        serialized = json.dumps(catalog, ensure_ascii=False)

        # Hard rule: ZERO Iran flag, ZERO echVPN, ZERO Crown/Hummus anywhere in response
        self.assertNotIn(IRAN_FLAG, serialized)
        self.assertNotIn("echVPN", serialized)
        self.assertNotIn("Crown", serialized)
        self.assertNotIn("Hummus", serialized)

        servers = catalog["servers"]
        self.assertEqual(len(servers), 4)

        # First node: compound flag 🇳🇱🇮🇷 -> Disruption + Netherlands flag 🇳🇱 + "Amsterdam 1"
        nl = servers[0]
        self.assertEqual(nl["label_en"], "Amsterdam 1")
        self.assertEqual(nl["flag"], "🇳🇱")
        self.assertEqual(nl["icon_type"], "flag")
        self.assertIn("disruption", nl["categories"])
        self.assertEqual(nl["outbound"]["tag"], nl["id"])

        # Group 6 Iran Gateway: neutral shield icon, NO flag, plain city label, diaspora subtitle
        ir = servers[2]
        self.assertIsNone(ir["flag"])
        self.assertEqual(ir["icon_type"], "shield")
        self.assertEqual(ir["label_en"], "Tehran 1")
        self.assertEqual(ir["subtitle_fa"], IRAN_SUBTITLE_FA)
        self.assertEqual(ir["subtitle_en"], IRAN_SUBTITLE_EN)
        self.assertIn("iran", ir["categories"])

        # Group 7 WireGuard under sing-box 1.11+ endpoints
        wg = servers[3]
        self.assertEqual(wg["config_section"], "endpoints")
        self.assertIn("gaming", wg["categories"])

        # Streaming has 0 servers -> must be hidden!
        cat_slugs = [c["slug"] for c in catalog["categories"]]
        self.assertIn("all", cat_slugs)
        self.assertIn("disruption", cat_slugs)
        self.assertIn("gaming", cat_slugs)
        self.assertIn("iran", cat_slugs)
        self.assertNotIn("streaming", cat_slugs)

    def test_trial_groups_exclude_gaming_group_7(self) -> None:
        raw = [
            RawProbeServer(group_id=1, section="outbounds", raw_entry={"tag": "🇳🇱 Amsterdam", "type": "vless"}),
            RawProbeServer(group_id=6, section="outbounds", raw_entry={"tag": "🇮🇷 Tehran", "type": "vless"}),
            RawProbeServer(group_id=7, section="endpoints", raw_entry={"tag": "🇩🇪 Frankfurt WG", "type": "wireguard"}),
        ]
        # Trial strictly allowed only groups {1, 6}
        catalog = normalize_server_catalog(raw, allowed_group_ids={1, 6})
        self.assertEqual(len(catalog["servers"]), 2)
        cat_slugs = [c["slug"] for c in catalog["categories"]]
        self.assertNotIn("gaming", cat_slugs)
        self.assertIn("iran", cat_slugs)

    def test_stable_server_id_and_etag(self) -> None:
        id1 = stable_server_id(1, "🇳🇱 Amsterdam Crown", "vless")
        id2 = stable_server_id(1, "  🇳🇱  amsterdam   crown ", "VLESS")
        id3 = stable_server_id(7, "🇳🇱 Amsterdam Crown", "vless")
        self.assertEqual(id1, id2)
        self.assertNotEqual(id1, id3)
        self.assertTrue(id1.startswith("srv_"))

        raw = [RawProbeServer(group_id=1, section="outbounds", raw_entry={"tag": "🇳🇱 Amsterdam", "type": "vless"})]
        c1 = normalize_server_catalog(raw, updated_at="2026-12-02T00:00:00Z")
        c2 = normalize_server_catalog(raw, updated_at="2026-12-02T01:00:00Z")
        self.assertEqual(compute_catalog_etag(c1), compute_catalog_etag(c2))

    def test_extract_proxy_entries_supports_outbounds_and_endpoints(self) -> None:
        singbox = {
            "outbounds": [
                {"type": "direct", "tag": "direct"},
                {"type": "block", "tag": "block"},
                {"type": "vless", "tag": "🇳🇱 AMS"},
                {"type": "shadowsocks", "tag": "🇸🇪 STO"},
            ],
            "endpoints": [
                {"type": "wireguard", "tag": "🇩🇪 FRA WG"},
            ],
        }
        entries = extract_proxy_entries(singbox)
        self.assertEqual(len(entries), 3)
        self.assertEqual([s for s, _ in entries], ["outbounds", "outbounds", "endpoints"])


class TestTetra98PaymentCrypto(unittest.TestCase):
    def test_webhook_signature_valid_and_replay_rejected(self) -> None:
        secret = "whsec_test_secret_123456"
        body = json.dumps(
            {
                "event": "payment.paid",
                "event_id": "evt-001",
                "token": "tok_abc",
                "status": "paid",
                "order_id": "PP-1764710400-ABCD1234",
                "amount": "1950000",
                "payable_amount": "1960000",
                "received_amount": "1960000",
            }
        ).encode("utf-8")
        now = 1_764_710_500
        sig = sign_tetra98_webhook(body, now, secret)

        self.assertTrue(
            verify_tetra98_webhook_signature(
                raw_body=body,
                signature_header=sig,
                webhook_secret=secret,
                now_ts=now + 60,
            )
        )
        # Replay > 5 minutes old rejected
        self.assertFalse(
            verify_tetra98_webhook_signature(
                raw_body=body,
                signature_header=sig,
                webhook_secret=secret,
                now_ts=now + 301,
            )
        )
        # Tampered body rejected
        self.assertFalse(
            verify_tetra98_webhook_signature(
                raw_body=body + b" ",
                signature_header=sig,
                webhook_secret=secret,
                now_ts=now + 10,
            )
        )

    def test_settlement_validation_blocks_mismatch_partial_and_sandbox_in_prod(self) -> None:
        valid_payload = {
            "status": "paid",
            "order_id": "PP-1-ABCD",
            "amount": "1950000",
            "payable_amount": "1950000",
            "received_amount": "1950000",
        }
        ok, reason = validate_tetra98_settlement(
            payload=valid_payload,
            expected_order_code="PP-1-ABCD",
            expected_amount_rial=1_950_000,
            allow_sandbox=False,
        )
        self.assertTrue(ok)
        self.assertEqual(reason, "ok")

        # Sandbox header rejected in production
        ok_sb, reason_sb = validate_tetra98_settlement(
            payload=valid_payload,
            expected_order_code="PP-1-ABCD",
            expected_amount_rial=1_950_000,
            allow_sandbox=False,
            sandbox_header="true",
        )
        self.assertFalse(ok_sb)
        self.assertEqual(reason_sb, "sandbox_event_rejected_in_production")

        # Amount mismatch rejected
        ok_amt, _ = validate_tetra98_settlement(
            payload={**valid_payload, "amount": "100000"},
            expected_order_code="PP-1-ABCD",
            expected_amount_rial=1_950_000,
            allow_sandbox=False,
        )
        self.assertFalse(ok_amt)

        # Partial payment rejected
        ok_part, _ = validate_tetra98_settlement(
            payload={**valid_payload, "partial": True, "received_amount": "975000"},
            expected_order_code="PP-1-ABCD",
            expected_amount_rial=1_950_000,
            allow_sandbox=False,
        )
        self.assertFalse(ok_part)


class TestSecurityPrimitivesAndCircuitBreaker(unittest.TestCase):
    def test_otp_disposable_email_passwords_and_totp(self) -> None:
        self.assertTrue(is_disposable_email("tester@mailinator.com"))
        self.assertTrue(is_disposable_email("x@sub.yopmail.com"))
        self.assertFalse(is_disposable_email("user@gmail.com"))

        code = generate_otp_code()
        self.assertEqual(len(code), 6)
        self.assertTrue(code.isdigit())

        h = hash_otp_code("User@Gmail.com", code, "pepper-1")
        self.assertTrue(verify_otp_code("user@gmail.com", code, h, "pepper-1"))
        self.assertFalse(verify_otp_code("user@gmail.com", "000000" if code != "000000" else "111111", h, "pepper-1"))

        pw_hash = hash_password("StrongAdminPass!2026", iterations=10_000)
        self.assertTrue(verify_password("StrongAdminPass!2026", pw_hash))
        self.assertFalse(verify_password("wrong", pw_hash))

        secret = generate_totp_secret()
        now = int(time.time())
        totp = compute_totp_code(secret, for_time=now)
        self.assertTrue(verify_totp_code(secret, totp, for_time=now))
        self.assertFalse(verify_totp_code(secret, "000000" if totp != "000000" else "111111", for_time=now))

        username = generate_panel_username()
        self.assertTrue(username.startswith("pp_"))
        self.assertNotIn("@", username)

        order_code = generate_order_code()
        self.assertTrue(order_code.startswith("PP-"))

        self.assertEqual(compute_risk_score({"is_rooted": True, "is_emulator": True}), 65)

    def test_log_redaction(self) -> None:
        raw = "Bearer eyJhbGciOiJIUzI1NiJ9.abc.def https://panel.example.com/sub/secret123/sing_box otp=123456 550e8400-e29b-41d4-a716-446655440000"
        cleaned = redact_sensitive_text(raw)
        self.assertNotIn("eyJhbGci", cleaned)
        self.assertNotIn("secret123", cleaned)
        self.assertNotIn("123456", cleaned)
        self.assertNotIn("550e8400", cleaned)

    def test_circuit_breaker_transitions(self) -> None:
        now = [100.0]
        cb = CircuitBreaker(failure_threshold=2, recovery_timeout_seconds=30.0, clock=lambda: now[0])
        self.assertEqual(cb.state, CircuitState.CLOSED)
        cb.record_failure()
        self.assertEqual(cb.state, CircuitState.CLOSED)
        cb.record_failure()
        self.assertEqual(cb.state, CircuitState.OPEN)
        with self.assertRaises(CircuitBreakerOpenError):
            cb.before_call()

        now[0] += 31.0
        self.assertEqual(cb.state, CircuitState.HALF_OPEN)
        cb.record_success()
        self.assertEqual(cb.state, CircuitState.CLOSED)


class _FakeClientInfo:
    def __init__(self, host: str) -> None:
        self.host = host


class _FakeRequest:
    """Minimal stand-in for ``starlette.requests.Request`` used by resolve_client_ip."""

    def __init__(self, headers: dict[str, str], peer: str = "10.0.0.9") -> None:
        self.headers = {k.lower(): v for k, v in headers.items()}
        self.client = _FakeClientInfo(peer)


class TestClientIpResolution(unittest.TestCase):
    """
    Regression guard: ``X-Forwarded-For`` is client-controlled, so the left-most
    entry must never be trusted for rate limiting (it lets an attacker mint a new
    limiter bucket per request).
    """

    def test_prefers_x_real_ip_set_by_nginx(self) -> None:
        req = _FakeRequest({"X-Real-IP": "203.0.113.7", "X-Forwarded-For": "6.6.6.6, 198.51.100.4"})
        self.assertEqual(resolve_client_ip(req), "203.0.113.7")  # type: ignore[arg-type]

    def test_ignores_spoofed_leftmost_forwarded_entry(self) -> None:
        req = _FakeRequest({"X-Forwarded-For": "1.2.3.4, 203.0.113.7"})
        self.assertEqual(resolve_client_ip(req), "203.0.113.7")  # type: ignore[arg-type]

    def test_falls_back_to_peer_when_headers_absent(self) -> None:
        req = _FakeRequest({}, peer="198.51.100.9")
        self.assertEqual(resolve_client_ip(req), "198.51.100.9")  # type: ignore[arg-type]

    def test_rejects_garbage_and_unknown_headers(self) -> None:
        req = _FakeRequest({"X-Real-IP": "not-an-ip", "X-Forwarded-For": "unknown"}, peer="203.0.113.9")
        self.assertEqual(resolve_client_ip(req), "203.0.113.9")  # type: ignore[arg-type]

    def test_accepts_ipv6_and_strips_port(self) -> None:
        self.assertEqual(resolve_client_ip(_FakeRequest({"X-Real-IP": "[2001:db8::1]:443"})), "2001:db8::1")  # type: ignore[arg-type]
        self.assertEqual(resolve_client_ip(_FakeRequest({"X-Real-IP": "203.0.113.5:51234"})), "203.0.113.5")  # type: ignore[arg-type]


if __name__ == "__main__":
    unittest.main()
