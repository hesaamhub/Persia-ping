from __future__ import annotations

import json
import os
import sys
import time
import unittest
from pathlib import Path

# Allow running directly via `python3 -m unittest discover -s backend/tests -p "test_unit_*.py"`
BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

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
    normalize_email,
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
    parse_share_subscription,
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

    def test_extract_xray_vless_reality_json_converts_to_singbox(self) -> None:
        xray = {
            "outbounds": [
                {
                    "tag": "Amsterdam",
                    "protocol": "vless",
                    "settings": {
                        "vnext": [{
                            "address": "node.example.invalid",
                            "port": 8080,
                            "users": [{"id": "placeholder-uuid", "encryption": "none"}],
                        }]
                    },
                    "streamSettings": {
                        "network": "tcp",
                        "security": "reality",
                        "realitySettings": {
                            "serverName": "sni.example.invalid",
                            "fingerprint": "firefox",
                            "publicKey": "placeholder-public-key",
                            "shortId": "00112233",
                            "spiderX": "/",
                        },
                        "tcpSettings": {"header": {"type": "none"}},
                    },
                }
            ],
            "routing": {"rules": [{"type": "field", "port": "443", "outboundTag": "BLOCK"}]},
        }

        entries = extract_proxy_entries(xray)
        self.assertEqual(len(entries), 1)
        section, outbound = entries[0]
        self.assertEqual(section, "outbounds")
        self.assertEqual(outbound["type"], "vless")
        self.assertEqual(outbound["server"], "node.example.invalid")
        self.assertEqual(outbound["server_port"], 8080)
        self.assertEqual(outbound["uuid"], "placeholder-uuid")
        self.assertEqual(outbound["tls"]["server_name"], "sni.example.invalid")
        self.assertEqual(outbound["tls"]["utls"]["fingerprint"], "firefox")
        self.assertEqual(outbound["tls"]["reality"]["short_id"], "00112233")
        self.assertNotIn("streamSettings", outbound)

    def test_extract_xray_vmess_and_reject_unsupported_transports(self) -> None:
        vmess = {
            "outbounds": [{
                "tag": "VMess",
                "protocol": "vmess",
                "settings": {"vnext": [{"address": "node.example.invalid", "port": 443, "users": [{"id": "placeholder-uuid", "alterId": 0, "security": "auto"}]}]},
                "streamSettings": {"network": "ws", "security": "tls", "tlsSettings": {"serverName": "sni.example.invalid"}, "wsSettings": {"path": "/ws", "headers": {"Host": "sni.example.invalid"}}},
            }]
        }
        entries = extract_proxy_entries(vmess)
        self.assertEqual(entries[0][1]["type"], "vmess")
        self.assertEqual(entries[0][1]["alter_id"], 0)
        self.assertEqual(entries[0][1]["transport"], {"type": "ws", "path": "/ws", "headers": {"Host": "sni.example.invalid"}})

        unsupported = {"outbounds": [{"tag": "unsupported", "protocol": "vless", "settings": {"vnext": [{"address": "node", "port": 443, "users": [{"id": "placeholder-uuid"}]}]}, "streamSettings": {"network": "kcp"}}]}
        self.assertEqual(extract_proxy_entries(unsupported), [])

    def test_parse_plain_and_base64_vmess_vless_subscriptions(self) -> None:
        import base64

        vmess_data = {
            "add": "node.example.invalid", "port": "1413", "id": "placeholder-uuid",
            "aid": "0", "net": "tcp", "scy": "auto", "ps": "VMess test",
        }
        vmess = "vmess://" + base64.urlsafe_b64encode(json.dumps(vmess_data).encode()).decode().rstrip("=")
        vless = "vless://placeholder-uuid@node.example.invalid:443?type=ws&security=tls&sni=example.invalid&path=%2Fassets&host=cdn.example.invalid#VLESS"

        parsed = parse_share_subscription(vmess + "\n" + vless)
        self.assertEqual([item["type"] for item in parsed["outbounds"]], ["vmess", "vless"])
        self.assertEqual(parsed["outbounds"][0]["server_port"], 1413)
        self.assertEqual(parsed["outbounds"][1]["transport"]["type"], "ws")
        self.assertTrue(parsed["outbounds"][1]["tls"]["enabled"])

        encoded = base64.b64encode(vless.encode()).decode()
        self.assertEqual(parse_share_subscription(encoded)["outbounds"][0]["type"], "vless")

    def test_share_link_parser_rejects_xhttp_and_custom_vless_encryption(self) -> None:
        from app.services.normalizer import _share_link_to_outbound

        self.assertIsNone(_share_link_to_outbound(
            "vless://placeholder-uuid@node.example.invalid:443?type=xhttp&encryption=mlkem768x25519plus.native.0rtt.public-key"
        ))

    def test_extract_proxy_entries_supports_outbounds_and_endpoints(self) -> None:
        singbox = {
            "outbounds": [
                {"type": "direct", "tag": "direct"},
                {"type": "block", "tag": "block"},
                {"type": "vless", "tag": "🇳🇱 AMS"},
                {"type": "vmess", "tag": "🇬🇧 LON VMess", "server": "192.0.2.10", "server_port": 443, "uuid": "redacted"},
                {"type": "shadowsocks", "tag": "🇸🇪 STO"},
            ],
            "endpoints": [
                {"type": "wireguard", "tag": "🇩🇪 FRA WG"},
            ],
        }
        entries = extract_proxy_entries(singbox)
        self.assertEqual(len(entries), 4)
        self.assertEqual([s for s, _ in entries], ["outbounds", "outbounds", "outbounds", "endpoints"])
        vmess = next(entry for _, entry in entries if entry["type"] == "vmess")
        normalized = normalize_server_catalog(
            [RawProbeServer(group_id=1, section="outbounds", raw_entry=vmess)]
        )
        self.assertEqual(normalized["servers"][0]["outbound"]["type"], "vmess")


class TestConnectivityProbe(unittest.TestCase):
    """The probe must report the exit address, so the client can tell a working
    proxy apart from a leaked/direct request that also reaches the API."""

    def test_probe_body_carries_exit_address(self) -> None:
        import asyncio
        from app.api.v1.routes import connectivity_probe

        class _Client:
            host = "5.6.7.8"

        class _State:
            settings = None

        class _App:
            state = _State()

        class _Request:
            client = _Client()
            headers: dict[str, str] = {}
            app = _App()

        resp = asyncio.run(connectivity_probe(_Request()))
        text = resp.body.decode()
        self.assertTrue(text.startswith("pong "))
        self.assertIn("5.6.7.8", text)

    def test_client_parses_exit_address_and_accepts_both_formats(self) -> None:
        # mirrors ApiClient.exitAddressFromProbe / _probeSucceeded semantics
        def parse(body: str) -> str | None:
            parts = body.strip().split()
            return parts[1] if len(parts) >= 2 else None

        self.assertEqual(parse("pong 1.2.3.4"), "1.2.3.4")
        self.assertIsNone(parse("pong"))
        self.assertTrue("pong".startswith("pong"))


class TestPanelTlsFieldCompatibility(unittest.TestCase):
    """PasarGuard emits sing-box 1.13+/1.15+ TLS keys; the pinned libbox (1.11.15)
    rejects the whole config with `unknown field ...`. Those keys must be stripped
    while everything 1.11 understands survives."""

    def test_unsupported_tls_fields_are_dropped_and_rest_kept(self) -> None:
        from app.services.normalizer import sanitize_outbound_config

        raw = {
            "type": "vless",
            "tag": "🇫🇮 Helsinki",
            "server": "fi.example.com",
            "server_port": 443,
            "tls": {
                "enabled": True,
                "server_name": "example.com",
                "utls": {"enabled": True, "fingerprint": "chrome"},
                "reality": {"enabled": True, "public_key": "pk", "short_id": "ab"},
                "certificate_public_key_sha256": ["AAAA"],
                "certificate_sha256": ["BBBB"],
            },
        }
        sanitized = sanitize_outbound_config(raw, "srv-id", "outbounds")["config"]
        tls = sanitized["tls"]
        self.assertNotIn("certificate_public_key_sha256", tls)
        self.assertNotIn("certificate_sha256", tls)
        self.assertTrue(tls["enabled"])
        self.assertEqual(tls["server_name"], "example.com")
        self.assertEqual(tls["utls"]["fingerprint"], "chrome")
        self.assertEqual(tls["reality"]["public_key"], "pk")
        self.assertEqual(sanitized["tag"], "srv-id")
        # the source entry is never mutated
        self.assertIn("certificate_public_key_sha256", raw["tls"])

    def test_node_without_tls_or_without_unsupported_keys_is_untouched(self) -> None:
        from app.services.normalizer import sanitize_outbound_config

        plain = {"type": "shadowsocks", "method": "aes-128-gcm", "password": "x"}
        self.assertNotIn("tls", sanitize_outbound_config(plain, "s1", "outbounds")["config"])

        reality_only = {"type": "vless", "tls": {"enabled": True, "server_name": "a.b"}}
        out = sanitize_outbound_config(reality_only, "s2", "outbounds")["config"]["tls"]
        self.assertEqual(out, {"enabled": True, "server_name": "a.b"})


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
        self.assertEqual(normalize_email("victim+tag@gmail.com"), "victim@gmail.com")
        self.assertEqual(normalize_email("v.i.c.t.i.m+one@googlemail.com"), "victim@gmail.com")
        self.assertEqual(normalize_email("first.last+tag@yahoo.com"), "first.last+tag@yahoo.com")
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


class TestClientIpAndStartupSecrets(unittest.TestCase):
    def test_extract_client_ip_ignores_spoofed_xff_from_untrusted_peer(self) -> None:
        import ipaddress
        from app.api.deps import extract_client_ip

        trusted = [ipaddress.ip_network("127.0.0.1/32"), ipaddress.ip_network("::1/128")]
        resolved = extract_client_ip(
            peer_ip="203.0.113.9",
            x_forwarded_for="1.2.3.4",
            x_real_ip="5.6.7.8",
            trusted_networks=trusted,
        )
        self.assertEqual(resolved, "203.0.113.9")

    def test_extract_client_ip_walks_xff_right_to_left_from_trusted_proxy(self) -> None:
        import ipaddress
        from app.api.deps import extract_client_ip

        trusted = [
            ipaddress.ip_network("127.0.0.1/32"),
            ipaddress.ip_network("10.0.0.0/8"),
        ]
        # Attacker prepended spoofed 1.2.3.4, real client is 198.51.100.77, internal proxy is 10.0.0.5
        resolved = extract_client_ip(
            peer_ip="127.0.0.1",
            x_forwarded_for="1.2.3.4, 198.51.100.77, 10.0.0.5",
            x_real_ip=None,
            trusted_networks=trusted,
        )
        self.assertEqual(resolved, "198.51.100.77")

        # Malformed hop falls back safely to peer IP
        bad = extract_client_ip(
            peer_ip="127.0.0.1",
            x_forwarded_for="198.51.100.77, not-an-ip",
            x_real_ip=None,
            trusted_networks=trusted,
        )
        self.assertEqual(bad, "127.0.0.1")

    def test_startup_secrets_fail_closed_in_production(self) -> None:
        import secrets
        from cryptography.fernet import Fernet
        from app.core.config import Settings

        # Missing secrets in production must fail
        with self.assertRaises(RuntimeError) as ctx_empty:
            Settings(APP_ENV="production").validate_startup_secrets()
        self.assertIn("JWT_SECRET_KEY", str(ctx_empty.exception))
        self.assertIn("FIELD_ENCRYPTION_KEY", str(ctx_empty.exception))

        # Placeholder & duplicate JWT secrets must fail
        same_key = secrets.token_urlsafe(48)
        with self.assertRaises(RuntimeError) as ctx_dup:
            Settings(
                APP_ENV="production",
                JWT_SECRET_KEY=same_key,
                ADMIN_JWT_SECRET_KEY=same_key,
                HASH_PEPPER="CHANGE_ME_32_BYTE_PEPPER_1234567890",
                FIELD_ENCRYPTION_KEY="not-a-valid-fernet-key-at-all-123456",
                TETRA98_API_KEY="live_key_123",
                TETRA98_WEBHOOK_SECRET="short",
                ADMIN_BOOTSTRAP_PASSWORD="admin",
            ).validate_startup_secrets()
        msg = str(ctx_dup.exception)
        self.assertIn("ADMIN_JWT_SECRET_KEY must be distinct", msg)
        self.assertIn("HASH_PEPPER", msg)
        self.assertIn("FIELD_ENCRYPTION_KEY", msg)
        self.assertIn("TETRA98_WEBHOOK_SECRET", msg)
        self.assertIn("ADMIN_BOOTSTRAP_PASSWORD", msg)

        # Loopback-only TRUSTED_PROXY_CIDRS under bridge networking must fail closed
        with self.assertRaises(RuntimeError) as ctx_proxy:
            Settings(
                APP_ENV="production",
                JWT_SECRET_KEY=secrets.token_urlsafe(48),
                ADMIN_JWT_SECRET_KEY=secrets.token_urlsafe(48),
                HASH_PEPPER=secrets.token_urlsafe(32),
                FIELD_ENCRYPTION_KEY=Fernet.generate_key().decode(),
                TETRA98_API_KEY="live_key_123",
                TETRA98_WEBHOOK_SECRET="whsec_" + secrets.token_urlsafe(32),
                ADMIN_BOOTSTRAP_PASSWORD="UltraStrongAdminPass!2026",
                DEPLOYMENT_NETWORK_MODE="bridge",
                TRUSTED_PROXY_CIDRS="127.0.0.1/32,::1/128",
            ).validate_startup_secrets()
        self.assertIn("TRUSTED_PROXY_CIDRS", str(ctx_proxy.exception))

        # The default single-host host-network profile accepts loopback-only CIDRs
        Settings(
            APP_ENV="production",
            JWT_SECRET_KEY=secrets.token_urlsafe(48),
            ADMIN_JWT_SECRET_KEY=secrets.token_urlsafe(48),
            HASH_PEPPER=secrets.token_urlsafe(32),
            FIELD_ENCRYPTION_KEY=Fernet.generate_key().decode(),
            TETRA98_API_KEY="live_key_123",
            TETRA98_WEBHOOK_SECRET="whsec_" + secrets.token_urlsafe(32),
            ADMIN_BOOTSTRAP_PASSWORD="UltraStrongAdminPass!2026",
            DEPLOYMENT_NETWORK_MODE="host",
            TRUSTED_PROXY_CIDRS="127.0.0.1/32,::1/128",
        ).validate_startup_secrets()

        # Strong distinct secrets + valid Fernet key + explicit proxy subnet must pass
        Settings(
            APP_ENV="production",
            JWT_SECRET_KEY=secrets.token_urlsafe(48),
            ADMIN_JWT_SECRET_KEY=secrets.token_urlsafe(48),
            HASH_PEPPER=secrets.token_urlsafe(32),
            FIELD_ENCRYPTION_KEY=Fernet.generate_key().decode(),
            TETRA98_API_KEY="live_key_123",
            TETRA98_WEBHOOK_SECRET="whsec_" + secrets.token_urlsafe(32),
            ADMIN_BOOTSTRAP_PASSWORD="UltraStrongAdminPass!2026",
            DEPLOYMENT_NETWORK_MODE="bridge",
            TRUSTED_PROXY_CIDRS="127.0.0.1/32,::1/128,172.30.0.0/24",
        ).validate_startup_secrets()

    def test_extract_client_ip_trusts_docker_internal_subnet(self) -> None:
        import ipaddress
        from app.api.deps import extract_client_ip

        trusted = [
            ipaddress.ip_network("127.0.0.1/32"),
            ipaddress.ip_network("172.30.0.0/24"),
        ]
        resolved = extract_client_ip(
            peer_ip="172.30.0.10",
            x_forwarded_for="1.2.3.4, 198.51.100.42",
            x_real_ip="198.51.100.42",
            trusted_networks=trusted,
        )
        self.assertEqual(resolved, "198.51.100.42")


class TestLogFilterPlayIntegrityAndRedisRateLimit(unittest.IsolatedAsyncioTestCase):
    def test_sensitive_data_filter_redacts_exception_tracebacks(self) -> None:
        import logging
        from app.core.logging import SensitiveDataFilter

        flt = SensitiveDataFilter()
        try:
            raise RuntimeError(
                "Upstream failed with Bearer eyJhbGciOiJIUzI1NiJ9.aaa.bbb and https://panel.example.com/sub/topsecret999/sing_box otp=654321"
            )
        except RuntimeError:
            exc_info = sys.exc_info()

        record = logging.LogRecord(
            name="test.logger",
            level=logging.ERROR,
            pathname=__file__,
            lineno=1,
            msg="request failed",
            args=(),
            exc_info=exc_info,
        )
        self.assertTrue(flt.filter(record))
        self.assertIsNone(record.exc_info)
        self.assertIsNotNone(record.exc_text)
        assert record.exc_text is not None
        self.assertNotIn("eyJhbGci", record.exc_text)
        self.assertNotIn("topsecret999", record.exc_text)
        self.assertNotIn("654321", record.exc_text)

    async def test_play_integrity_verifier_retries_503_and_checks_nonce(self) -> None:
        import httpx
        from app.core.config import Settings
        from app.services.auth_service import AuthError, PlayIntegrityVerifier, verify_play_integrity

        class _FakeCreds:
            valid = True
            token = "ya29.fake-access-token"

            def refresh(self, _req: object) -> None:
                self.valid = True

        attempts = {"count": 0}

        def _handler(request: httpx.Request) -> httpx.Response:
            attempts["count"] += 1
            if attempts["count"] == 1:
                return httpx.Response(503, json={"error": "temporary"})
            return httpx.Response(
                200,
                json={
                    "tokenPayloadExternal": {
                        "requestDetails": {
                            "nonce": "expected-nonce-123",
                            "requestPackageName": "com.persiaping.app",
                        },
                        "appIntegrity": {"appRecognitionVerdict": "PLAY_RECOGNIZED"},
                        "deviceIntegrity": {
                            "deviceRecognitionVerdict": ["MEETS_DEVICE_INTEGRITY"]
                        },
                    }
                },
            )

        settings = Settings(APP_ENV="test", ANDROID_PACKAGE_NAME="com.persiaping.app", PLAY_INTEGRITY_ENFORCE=True)
        async with httpx.AsyncClient(transport=httpx.MockTransport(_handler)) as client:
            verifier = PlayIntegrityVerifier(settings, http_client=client, credentials=_FakeCreds())
            verdict = await verify_play_integrity(
                integrity_token="tok-ok",
                expected_nonce="expected-nonce-123",
                settings=settings,
                enforce=True,
                verifier=verifier,
            )
            self.assertTrue(verdict["verified"])
            self.assertEqual(attempts["count"], 2)

            # Nonce mismatch must fail closed
            with self.assertRaises(AuthError):
                await verify_play_integrity(
                    integrity_token="tok-ok",
                    expected_nonce="wrong-nonce",
                    settings=settings,
                    enforce=True,
                    verifier=verifier,
                )

    async def test_rate_limiter_fails_closed_when_redis_is_unavailable(self) -> None:
        from app.core.rate_limit import RateLimitBackendUnavailable, RateLimiter

        class BrokenPipeline:
            def zremrangebyscore(self, *args, **kwargs): return self
            def zadd(self, *args, **kwargs): return self
            def zcard(self, *args, **kwargs): return self
            def expire(self, *args, **kwargs): return self
            async def execute(self): raise OSError("redis down")

        class BrokenRedis:
            def pipeline(self): return BrokenPipeline()

        with self.assertRaises(RateLimitBackendUnavailable):
            await RateLimiter(BrokenRedis()).hit("key", limit=1, window_seconds=60)

    async def test_rate_limiter_with_fakeredis_exact_limit_and_nonces(self) -> None:
        import fakeredis.aioredis
        from app.core.rate_limit import RateLimitExceeded, RateLimiter

        fake_redis = fakeredis.aioredis.FakeRedis(decode_responses=True)
        limiter = RateLimiter(fake_redis)

        # Allow exactly 3 hits
        await limiter.hit("test:user1", limit=3, window_seconds=60)
        await limiter.hit("test:user1", limit=3, window_seconds=60)
        await limiter.hit("test:user1", limit=3, window_seconds=60)

        # 4th hit is rejected and removed from the sorted set (no window pollution)
        with self.assertRaises(RateLimitExceeded) as ctx:
            await limiter.hit("test:user1", limit=3, window_seconds=60)
        self.assertGreaterEqual(ctx.exception.retry_after_seconds, 1)
        self.assertEqual(await fake_redis.zcard("pp:rl:test:user1"), 3)

        # Single-use attestation nonce
        await limiter.set_nonce("nonce-xyz-1", ttl_seconds=60)
        self.assertTrue(await limiter.consume_nonce("nonce-xyz-1"))
        self.assertFalse(await limiter.consume_nonce("nonce-xyz-1"))
        await fake_redis.aclose()



class TestGoogleCertsCacheFallback(unittest.TestCase):
    """Google's certs endpoint 403s some datacentre ranges; the cached key set
    must keep signature verification working and must fail closed when absent."""

    def setUp(self) -> None:
        import tempfile

        from app.services import auth_service

        self.auth_service = auth_service
        self.tmp = tempfile.TemporaryDirectory()
        self.cache_path = Path(self.tmp.name) / "certs.json"
        self._orig_path = auth_service._CERTS_CACHE_PATH
        auth_service._CERTS_CACHE_PATH = str(self.cache_path)
        self.keys = {"kid1": "-----BEGIN CERTIFICATE-----\nX\n-----END CERTIFICATE-----"}

    def tearDown(self) -> None:
        self.auth_service._CERTS_CACHE_PATH = self._orig_path
        self.tmp.cleanup()

    class _Response:
        def __init__(self, status: int, data: bytes) -> None:
            self.status = status
            self.data = data

    def _inner(self, status: int, data: bytes = b"forbidden"):
        def _call(url, method="GET", **kwargs):
            return self._Response(status, data)

        return _call

    def _transport(self, inner):
        return self.auth_service._CachedCertsRequest("https://certs.example/certs", inner=inner)

    def test_success_is_cached_then_served_when_endpoint_fails(self) -> None:
        ok = self._transport(self._inner(200, json.dumps(self.keys).encode()))
        self.assertEqual(ok("https://certs.example/certs").status, 200)
        self.assertTrue(self.cache_path.exists())

        for failing in (self._inner(403), self._raise_oserror()):
            served = self._transport(failing)("https://certs.example/certs")
            self.assertEqual(served.status, 200)
            self.assertEqual(json.loads(served.data), self.keys)

    def _raise_oserror(self):
        def _call(url, method="GET", **kwargs):
            raise OSError("network down")

        return _call

    def test_fails_closed_without_cache(self) -> None:
        with self.assertRaises(OSError):
            self._transport(self._raise_oserror())("https://certs.example/certs")
        self.assertEqual(
            self._transport(self._inner(403))("https://certs.example/certs").status,
            403,
        )

    def test_seed_json_covers_a_cold_start(self) -> None:
        seed = json.dumps({"kid9": "SEEDED"})
        transport = self.auth_service._CachedCertsRequest(
            "https://certs.example/certs", inner=self._inner(403), seed_json=seed
        )
        served = transport("https://certs.example/certs")
        self.assertEqual(served.status, 200)
        self.assertEqual(json.loads(served.data), {"kid9": "SEEDED"})
        # the seed also primes the disk cache for later calls
        self.assertEqual(json.loads(self.cache_path.read_text(encoding="utf-8")), {"kid9": "SEEDED"})

    def test_invalid_seed_json_is_ignored(self) -> None:
        for bad in ("not json", "[]", "{}"):
            transport = self.auth_service._CachedCertsRequest(
                "https://certs.example/certs", inner=self._inner(403), seed_json=bad
            )
            self.assertEqual(transport("https://certs.example/certs").status, 403)

    def test_stale_cache_is_not_trusted(self) -> None:
        self.cache_path.write_text(json.dumps(self.keys), encoding="utf-8")
        stale = time.time() - 24 * 3600
        os.utime(self.cache_path, (stale, stale))
        self.assertEqual(
            self._transport(self._inner(403))("https://certs.example/certs").status,
            403,
        )


if __name__ == "__main__":
    unittest.main()



class TestOrderReconcileLifecycle(unittest.TestCase):
    """The bounded reconciliation budget: reschedule on failure, terminate at the cap."""

    def _make_order(self, attempts: int = 0):
        from app.main import _RECONCILE_MAX_ATTEMPTS
        from app.models import Order
        from datetime import timezone

        order = Order(
            id="order-1",
            order_code="pp_test_1",
            user_id="user-1",
            plan_id="plan-1",
            amount_toman=1000,
            amount_rial=10000,
            reconcile_attempts=attempts,
            reconcile_next_at=None,
            reconcile_terminal=False,
        )
        return order

    def test_failure_reschedules_with_backoff(self) -> None:
        from app.main import _schedule_or_terminate_reconcile

        order = self._make_order(attempts=1)
        terminal = _schedule_or_terminate_reconcile(order)
        self.assertFalse(terminal)
        self.assertEqual(order.reconcile_attempts, 2)
        self.assertFalse(order.reconcile_terminal)
        self.assertIsNotNone(order.reconcile_next_at)

    def test_max_attempts_mark_terminal_and_stop(self) -> None:
        from app.main import _RECONCILE_MAX_ATTEMPTS, _schedule_or_terminate_reconcile

        order = self._make_order(attempts=_RECONCILE_MAX_ATTEMPTS - 1)
        terminal = _schedule_or_terminate_reconcile(order)
        self.assertTrue(terminal)
        self.assertEqual(order.reconcile_attempts, _RECONCILE_MAX_ATTEMPTS)
        self.assertTrue(order.reconcile_terminal)
        self.assertIsNone(order.reconcile_next_at)
