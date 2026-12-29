from __future__ import annotations

import json
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit

import httpx

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import Settings
from app.services.guard_panel_client import GuardPanelClient


class GuardPanelClientTests(unittest.IsolatedAsyncioTestCase):
    async def test_guard_create_and_fetch_links_uses_service_mapping_and_api_key(self) -> None:
        seen: list[httpx.Request] = []

        async def handler(request: httpx.Request) -> httpx.Response:
            seen.append(request)
            if request.url.path == "/api/services":
                return httpx.Response(200, json={"items": [
                    {"id": 14, "name": "All Tunnel"}, {"id": 11, "name": "All"},
                ]})
            if request.url.path == "/api/subscriptions" and request.method == "POST":
                body = json.loads(request.content)
                return httpx.Response(201, json=[{
                    "username": body[0]["username"],
                    "services": body[0]["services"],
                    "enabled": True,
                    "subscription_link": "not-stored-public-link",
                }])
            if request.url.path.endswith("/links"):
                return httpx.Response(200, json={"links": [{
                    "label": "Frankfurt 1",
                    "link_name": "VMess",
                    "link": "vmess://eyJhZGQiOiJub2RlLmV4YW1wbGUuaW52YWxpZCIsInBvcnQiOiI0NDMiLCJpZCI6InJlZGFjdGVkLXV1aWQiLCJhaWQiOiIwIiwibmV0IjoidGNwIiwic2N5IjoiYXV0byJ9",
                }]})
            return httpx.Response(404, json={"message": "not found"})

        settings = Settings(
            PANEL_PROVIDER="guard", PANEL_BASE_URL="https://guard.example.invalid",
            PANEL_API_KEY="test-key", GUARD_TRIAL_SERVICE_ID=4, GUARD_PAID_SERVICE_ID=1,
        )
        client = GuardPanelClient(settings, transport=httpx.MockTransport(handler))
        try:
            expiry = datetime.now(timezone.utc) + timedelta(days=3)
            result = await client.create_user(
                username="pp_test", data_limit_bytes=1024**3, expire=expiry,
                group_ids=[1, 6], reset_daily=True,
            )
            self.assertEqual(result["subscription_url"], "guard+links://pp_test")
            self.assertEqual(result["services"], [14])
            create_request = next(request for request in seen if request.method == "POST" and request.url.path == "/api/subscriptions")
            payload = json.loads(create_request.content)[0]
            self.assertEqual(payload["services"], [14])
            self.assertEqual(payload["limit_usage"], 1024**3)
            self.assertIsInstance(payload["limit_expire"], int)
            self.assertEqual(seen[0].headers["X-API-Key"], "test-key")

            config = await client.fetch_singbox_subscription(result["subscription_url"], "user_test")
            self.assertEqual(config["outbounds"][0]["type"], "vmess")
            self.assertEqual(config["outbounds"][0]["tag"], "Frankfurt 1")
            # Group attribution must never read the display name again: a node called
            # "Turkey Gaming" must not be handed out as paid-only Gaming group 7.
            self.assertIsNone(client.group_id_for_tag("🇹🇷 Turkey Gaming"))
            self.assertIsNone(client.group_id_for_tag("🇩🇪 Frankfurt"))
            # …and an entry whose service Persia Ping does not know stays unmapped, so the
            # caller drops it instead of defaulting it to group 1.
            self.assertIsNone(client.group_id_for_entry({"tag": "Alien", "pp_service_id": 999}))
            # A service Persia Ping assigns itself resolves to the base group…
            self.assertEqual(client.group_id_for_entry({"tag": "All", "pp_service_id": 1}), 1)
            # …and an operator-declared service->group map is the only way to reach 7.
            mapped = GuardPanelClient(
                Settings(
                    PANEL_PROVIDER="guard", PANEL_BASE_URL="https://guard.example.invalid",
                    PANEL_API_KEY="test-key", GUARD_TRIAL_SERVICE_ID=4, GUARD_PAID_SERVICE_ID=1,
                    GUARD_SERVICE_GROUPS="14:7",
                ),
                transport=httpx.MockTransport(handler),
            )
            try:
                self.assertEqual(mapped.group_id_for_entry({"tag": "x", "pp_service_id": 14}), 7)
                self.assertEqual(mapped.group_id_for_entry({"tag": "x", "group_id": 6}), 6)
            finally:
                await mapped.close()
            self.assertTrue(any(urlsplit(str(request.url)).path.endswith("/links") for request in seen))
        finally:
            await client.close()

    async def test_update_recreates_missing_legacy_account_on_guard(self) -> None:
        requests: list[tuple[str, str]] = []

        async def handler(request: httpx.Request) -> httpx.Response:
            requests.append((request.method, request.url.path))
            if request.method == "GET" and request.url.path == "/api/subscriptions":
                return httpx.Response(200, json={"items": []})
            if request.method == "GET" and request.url.path == "/api/services":
                return httpx.Response(200, json={"items": [{"id": 4, "name": "All Tunnel"}]})
            if request.method == "POST" and request.url.path == "/api/subscriptions":
                body = json.loads(request.content)
                return httpx.Response(201, json=[{
                    "username": body[0]["username"],
                    "services": body[0]["services"],
                    "enabled": True,
                }])
            return httpx.Response(404, json={"message": "not found"})

        settings = Settings(
            PANEL_PROVIDER="guard", PANEL_BASE_URL="https://guard.example.invalid",
            PANEL_API_KEY="test-key",
        )
        client = GuardPanelClient(settings, transport=httpx.MockTransport(handler))
        try:
            result = await client.modify_user(
                username="legacy_slot", data_limit_bytes=1024**3,
                expire=datetime.now(timezone.utc) + timedelta(days=3),
                group_ids=[1, 6], status="active", reset_daily=True,
            )
            self.assertEqual(result["services"], [4])
            self.assertIn(("POST", "/api/subscriptions"), requests)
        finally:
            await client.close()

    async def test_paid_update_uses_paid_service_and_bulk_reset_batches(self) -> None:
        requests: list[tuple[str, str, dict]] = []

        async def handler(request: httpx.Request) -> httpx.Response:
            body = json.loads(request.content) if request.content else {}
            requests.append((request.method, request.url.path, body))
            if request.method == "GET" and request.url.path == "/api/services":
                return httpx.Response(200, json={"items": [
                    {"id": 101, "name": "All Tunnel"}, {"id": 202, "name": "All"},
                ]})
            if request.method == "GET" and request.url.path == "/api/subscriptions":
                return httpx.Response(200, json={"items": [{
                    "username": "pp_paid", "enabled": True, "services": [4],
                }]})
            if request.method == "PUT":
                self.assertEqual(body["services"], [202])
                return httpx.Response(200, json=[{"username": "pp_paid", "services": [202], "enabled": True}])
            if request.url.path == "/api/subscriptions/reset":
                return httpx.Response(200, json={"message": "reset"})
            return httpx.Response(200, json={"items": []})

        settings = Settings(
            PANEL_PROVIDER="guard", PANEL_BASE_URL="https://guard.example.invalid",
            PANEL_API_KEY="test-key",
        )
        client = GuardPanelClient(settings, transport=httpx.MockTransport(handler))
        try:
            await client.modify_user(
                username="pp_paid", data_limit_bytes=10_000, expire=datetime.now(timezone.utc),
                group_ids=[1, 6, 7], reset_daily=False,
            )
            await client.reset_users_usage([f"pp_{index}" for index in range(21)])
            reset_batches = [body["usernames"] for method, path, body in requests if path == "/api/subscriptions/reset"]
            self.assertEqual([len(batch) for batch in reset_batches], [10, 10, 1])
        finally:
            await client.close()


if __name__ == "__main__":
    unittest.main()
