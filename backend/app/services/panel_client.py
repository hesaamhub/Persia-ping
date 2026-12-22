from __future__ import annotations

import asyncio
import json
import logging
import time
from datetime import datetime, timezone
from typing import Any, Optional

import httpx

from app.core.config import Settings
from app.services.circuit_breaker import CircuitBreaker, CircuitBreakerOpenError
from app.services.normalizer import RawProbeServer, extract_proxy_entries, parse_share_subscription

logger = logging.getLogger(__name__)


class PanelClientError(RuntimeError):
    """Raised when an upstream panel API request fails."""


class PanelClient:
    """
    Backend-only upstream panel integration client.
    - Supports OAuth2 admin-token authentication, with legacy X-Api-Key fallback.
    - Never calls GET /api/hosts (403 for reseller key).
    - Inspects GET /openapi.json to verify optional endpoints and unlimited data_limit behavior.
    - Uses GET {subscription_url}/sing_box (underscore, never hyphen).
    - Wraps calls with timeouts, exponential backoff retries, circuit breaker, and TTL caches.
    """

    PROBE_GROUP_MAP = (1, 6, 7)

    def __init__(self, settings: Settings, redis_client: Any = None) -> None:
        self._settings = settings
        self._redis = redis_client
        self._breaker = CircuitBreaker(failure_threshold=5, recovery_timeout_seconds=30.0)
        self._client = httpx.AsyncClient(
            timeout=httpx.Timeout(connect=5.0, read=10.0, write=10.0, pool=5.0),
            follow_redirects=False,
        )
        self._spec_cache: Optional[dict[str, Any]] = None
        self._unlimited_uses_zero: bool = True  # Verified dynamically via openapi.json
        self._reset_strategy_field: Optional[str] = None
        self._reset_strategy_daily_value: Optional[str] = None
        self._reset_strategy_none_value: Optional[str] = None
        self._last_good_probe_servers: list[RawProbeServer] = []
        self._last_good_probe_at: Optional[str] = None
        self._last_good_probe_mono: float = 0.0
        self._mem_sub_cache: dict[str, tuple[float, dict[str, Any]]] = {}
        self._mem_user_cache: dict[str, tuple[float, Optional[dict[str, Any]]]] = {}
        self._admin_token: Optional[str] = None
        self._admin_token_expires_at: float = 0.0

    @property
    def circuit_state(self) -> str:
        return self._breaker.state.value

    async def close(self) -> None:
        await self._client.aclose()

    def _auth_headers(self, use_secondary: bool = False) -> dict[str, str]:
        key = (
            self._settings.PANEL_API_KEY_SECONDARY
            if use_secondary and self._settings.PANEL_API_KEY_SECONDARY
            else self._settings.PANEL_API_KEY
        )
        return {
            "X-Api-Key": key,
            "Accept": "application/json",
            "Content-Type": "application/json",
        }

    async def _bearer_headers(self, *, force_login: bool = False) -> dict[str, str]:
        username = getattr(self._settings, "PANEL_ADMIN_USERNAME", "")
        password = getattr(self._settings, "PANEL_ADMIN_PASSWORD", "")
        if username and password:
            if force_login or not self._admin_token or time.monotonic() >= self._admin_token_expires_at:
                response = await self._client.post(
                    f"{self._settings.PANEL_BASE_URL}/api/admin/token",
                    data={"username": username, "password": password},
                    headers={"Accept": "application/json"},
                )
                if response.status_code >= 400:
                    raise PanelClientError(f"Panel admin token request failed (HTTP {response.status_code})")
                body = response.json()
                token = body.get("access_token") if isinstance(body, dict) else None
                if not token:
                    raise PanelClientError("Panel admin token response did not contain access_token")
                self._admin_token = str(token)
                expires = body.get("expires_in", 900)
                try:
                    ttl = max(30, int(expires) - 30)
                except (TypeError, ValueError):
                    ttl = 870
                self._admin_token_expires_at = time.monotonic() + ttl
            return {"Authorization": f"Bearer {self._admin_token}", "Accept": "application/json", "Content-Type": "application/json"}
        return self._auth_headers()

    async def _request(
        self,
        method: str,
        path_or_url: str,
        *,
        is_absolute_url: bool = False,
        json_body: Optional[dict[str, Any]] = None,
        params: Optional[dict[str, Any]] = None,
        authenticated: bool = True,
        max_attempts: int = 3,
    ) -> httpx.Response:
        if not is_absolute_url and not self._settings.PANEL_BASE_URL:
            raise PanelClientError("PANEL_BASE_URL is not configured")

        url = path_or_url if is_absolute_url else f"{self._settings.PANEL_BASE_URL}{path_or_url}"
        self._breaker.before_call()

        last_exc: Optional[Exception] = None
        for attempt in range(1, max_attempts + 1):
            try:
                use_oauth = bool(getattr(self._settings, "PANEL_ADMIN_USERNAME", "") and getattr(self._settings, "PANEL_ADMIN_PASSWORD", ""))
                headers = await self._bearer_headers() if authenticated and use_oauth else (self._auth_headers(use_secondary=False) if authenticated else {"Accept": "application/json"})
                resp = await self._client.request(method, url, headers=headers, json=json_body, params=params)

                if authenticated and use_oauth and resp.status_code == 401:
                    self._admin_token = None
                    self._admin_token_expires_at = 0.0
                    headers = await self._bearer_headers(force_login=True)
                    resp = await self._client.request(method, url, headers=headers, json=json_body, params=params)
                elif authenticated and resp.status_code in (401, 403) and self._settings.PANEL_API_KEY_SECONDARY:
                    headers = self._auth_headers(use_secondary=True)
                    resp = await self._client.request(method, url, headers=headers, json=json_body, params=params)

                if authenticated and resp.status_code in (401, 403):
                    self._breaker.record_failure()
                    raise PanelClientError(f"Panel authentication failed (HTTP {resp.status_code})")
                if resp.status_code >= 500:
                    raise PanelClientError(f"Upstream panel returned HTTP {resp.status_code}")

                self._breaker.record_success()
                return resp
            except (httpx.TimeoutException, httpx.TransportError, PanelClientError) as exc:
                last_exc = exc
                self._breaker.record_failure()
                if attempt < max_attempts and self._breaker.allow_request():
                    await asyncio.sleep(0.35 * (2 ** (attempt - 1)))
                else:
                    break

        raise PanelClientError("Upstream panel unavailable") from last_exc

    @staticmethod
    def _collect_schema_enums(
        schema: Any,
        schemas: dict[str, Any],
        seen: Optional[set[str]] = None,
    ) -> list[str]:
        if not isinstance(schema, dict):
            return []
        visited = seen if seen is not None else set()
        values: list[str] = []

        ref = schema.get("$ref")
        if isinstance(ref, str) and ref.startswith("#/components/schemas/"):
            target_name = ref.rsplit("/", 1)[-1]
            if target_name not in visited:
                visited.add(target_name)
                values.extend(PanelClient._collect_schema_enums(schemas.get(target_name), schemas, visited))

        raw_enum = schema.get("enum")
        if isinstance(raw_enum, list):
            for item in raw_enum:
                if isinstance(item, str):
                    values.append(item)

        for key in ("anyOf", "allOf", "oneOf"):
            nested = schema.get(key)
            if isinstance(nested, list):
                for item in nested:
                    values.extend(PanelClient._collect_schema_enums(item, schemas, visited))

        return values

    @staticmethod
    def _detect_reset_strategy(
        schemas: dict[str, Any],
    ) -> tuple[Optional[str], Optional[str], Optional[str]]:
        candidate_fields = ("data_limit_reset_strategy", "reset_strategy", "data_limit_reset")
        for schema_name in ("UserCreate", "UserModify"):
            props = schemas.get(schema_name, {}).get("properties", {})
            if not isinstance(props, dict):
                continue
            for field_name in candidate_fields:
                if field_name not in props:
                    continue
                field_schema = props[field_name]
                enum_values = PanelClient._collect_schema_enums(field_schema, schemas)
                lower_map = {val.lower(): val for val in enum_values}
                daily_val: Optional[str] = None
                none_val: Optional[str] = None
                for candidate in ("day", "daily"):
                    if candidate in lower_map:
                        daily_val = lower_map[candidate]
                        break
                for candidate in ("no_reset", "none", "never"):
                    if candidate in lower_map:
                        none_val = lower_map[candidate]
                        break
                if not enum_values:
                    # Plain string property without explicit enum in OpenAPI schema
                    daily_val = "day"
                    none_val = "no_reset"
                return field_name, daily_val, none_val
        return None, None, None

    def _apply_reset_strategy(self, payload: dict[str, Any], *, reset_daily: bool) -> None:
        if reset_daily:
            if not self._reset_strategy_field or not self._reset_strategy_daily_value:
                raise PanelClientError(
                    "Upstream panel OpenAPI spec does not expose a daily traffic reset strategy field; "
                    "refusing to provision a daily-reset quota silently"
                )
            payload[self._reset_strategy_field] = self._reset_strategy_daily_value
        elif self._reset_strategy_field and self._reset_strategy_none_value:
            payload[self._reset_strategy_field] = self._reset_strategy_none_value

    async def verify_openapi_spec(self) -> dict[str, Any]:
        """
        Inspect GET {PANEL_BASE_URL}/openapi.json before calling create/modify/revoke endpoints.
        Confirms exact paths, HTTP methods, unlimited data_limit representation, and daily reset strategy support.
        """
        if self._spec_cache is not None:
            return self._spec_cache

        resp = await self._request("GET", "/openapi.json", authenticated=True)
        resp.raise_for_status()
        spec = resp.json()
        paths = spec.get("paths", {})
        schemas = spec.get("components", {}).get("schemas", {})

        # Inspect whether data_limit accepts null or expects 0 for unlimited
        user_create_schema = schemas.get("UserCreate", {}).get("properties", {}).get("data_limit", {})
        any_of = user_create_schema.get("anyOf", [])
        accepts_null = any(item.get("type") == "null" for item in any_of if isinstance(item, dict))
        self._unlimited_uses_zero = not accepts_null

        # Inspect daily traffic reset strategy field and enum values
        field_name, daily_val, none_val = self._detect_reset_strategy(schemas)
        self._reset_strategy_field = field_name
        self._reset_strategy_daily_value = daily_val
        self._reset_strategy_none_value = none_val

        summary = {
            "has_put_user": "put" in paths.get("/api/user/{username}", {}),
            "has_revoke_sub": "post" in paths.get("/api/user/{username}/revoke_sub", {}),
            "has_groups_simple": "get" in paths.get("/api/groups/simple", {}),
            "unlimited_uses_zero": self._unlimited_uses_zero,
            "supports_daily_reset": bool(field_name and daily_val),
            "reset_strategy_field": field_name,
            "reset_strategy_daily_value": daily_val,
            "reset_strategy_none_value": none_val,
        }
        self._spec_cache = summary
        return summary

    def _encode_data_limit(self, data_limit_bytes: Optional[int]) -> Optional[int]:
        if data_limit_bytes is None:
            return 0 if self._unlimited_uses_zero else None
        return int(data_limit_bytes)

    async def _cache_get(self, key: str) -> Any:
        if self._redis is None:
            return None
        try:
            return await self._redis.get(key)
        except Exception as exc:
            logger.warning("Redis cache read failed; using local cache fallback (%s)", type(exc).__name__)
            self._redis = None
            return None

    async def _cache_write(self, operation: str, *args: Any) -> None:
        if self._redis is None:
            return
        try:
            if operation == "setex":
                await self._redis.setex(*args)
            elif operation == "set":
                await self._redis.set(*args)
        except Exception as exc:
            logger.warning("Redis cache write failed; using local cache fallback (%s)", type(exc).__name__)
            self._redis = None

    async def _invalidate_user_cache(self, username: str) -> None:
        self._mem_user_cache.pop(username, None)
        if self._redis is not None:
            try:
                await self._redis.delete(f"pp:panel_user:{username}")
            except Exception:
                pass

    async def get_system_status(self) -> dict[str, Any]:
        resp = await self._request("GET", "/api/system")
        resp.raise_for_status()
        return resp.json()

    async def get_groups_simple(self) -> list[dict[str, Any]]:
        resp = await self._request("GET", "/api/groups/simple", params={"all": "true"})
        resp.raise_for_status()
        return resp.json()

    async def get_user(self, username: str, *, use_cache: bool = True) -> Optional[dict[str, Any]]:
        ttl = max(10, self._settings.PANEL_SUB_CACHE_SECONDS)
        redis_key = f"pp:panel_user:{username}"

        if use_cache:
            if self._redis is not None:
                cached = await self._cache_get(redis_key)
                if cached is not None:
                    return None if cached == "__NONE__" else json.loads(cached)
            else:
                now = time.monotonic()
                mem = self._mem_user_cache.get(username)
                if mem and mem[0] > now:
                    return mem[1]

        resp = await self._request("GET", f"/api/user/{username}")
        if resp.status_code == 404:
            result: Optional[dict[str, Any]] = None
        else:
            resp.raise_for_status()
            result = resp.json()

        if use_cache:
            if self._redis is not None:
                await self._cache_write("setex", redis_key, ttl, "__NONE__" if result is None else json.dumps(result))
            else:
                self._mem_user_cache[username] = (time.monotonic() + ttl, result)
        return result

    async def create_user(
        self,
        *,
        username: str,
        data_limit_bytes: Optional[int],
        expire: datetime,
        group_ids: list[int],
        reset_daily: bool = False,
    ) -> dict[str, Any]:
        await self.verify_openapi_spec()
        payload: dict[str, Any] = {
            "username": username,
            "status": "active",
            "data_limit": self._encode_data_limit(data_limit_bytes),
            "expire": expire.astimezone(timezone.utc).isoformat(),
            "group_ids": [int(g) for g in group_ids],
        }
        self._apply_reset_strategy(payload, reset_daily=reset_daily)
        try:
            resp = await self._request("POST", "/api/user", json_body=payload)
            resp.raise_for_status()
            data = resp.json()
        except Exception:
            # POST may have succeeded upstream before a timeout, or the client may
            # be retrying after its own DB transaction rolled back. Reconcile by
            # stable username and update instead of blindly creating a duplicate.
            existing = await self.get_user(username, use_cache=False)
            if existing is None:
                raise
            data = await self.modify_user(
                username=username, data_limit_bytes=data_limit_bytes, expire=expire,
                group_ids=group_ids, status="active", reset_daily=reset_daily,
            )
        await self._invalidate_user_cache(username)
        return data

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
        await self.verify_openapi_spec()
        payload: dict[str, Any] = {
            "status": status,
            "data_limit": self._encode_data_limit(data_limit_bytes),
            "expire": expire.astimezone(timezone.utc).isoformat(),
            "group_ids": [int(g) for g in group_ids],
        }
        self._apply_reset_strategy(payload, reset_daily=reset_daily)
        resp = await self._request("PUT", f"/api/user/{username}", json_body=payload)
        resp.raise_for_status()
        data = resp.json()
        await self._invalidate_user_cache(username)
        return data

    async def revoke_user_subscription(self, username: str) -> dict[str, Any]:
        spec = await self.verify_openapi_spec()
        if not spec.get("has_revoke_sub"):
            raise PanelClientError("Panel OpenAPI spec does not expose /api/user/{username}/revoke_sub")
        resp = await self._request("POST", f"/api/user/{username}/revoke_sub")
        resp.raise_for_status()
        data = resp.json()
        await self._invalidate_user_cache(username)
        return data

    async def delete_user(self, username: str) -> None:
        resp = await self._request("DELETE", f"/api/user/{username}")
        if resp.status_code not in (200, 204, 404):
            resp.raise_for_status()
        await self._invalidate_user_cache(username)

    async def fetch_singbox_subscription(self, subscription_url: str, cache_key: str) -> dict[str, Any]:
        """
        Fetch sing-box JSON from GET {subscription_url}/sing_box (underscore!) with 60s cache.
        """
        ttl = max(10, self._settings.PANEL_SUB_CACHE_SECONDS)
        redis_key = f"pp:sub:{cache_key}"

        if self._redis is not None:
            cached = await self._cache_get(redis_key)
            if cached:
                return json.loads(cached)
        else:
            now = time.monotonic()
            mem = self._mem_sub_cache.get(cache_key)
            if mem and mem[0] > now:
                return mem[1]

        base_sub = subscription_url.rstrip("/")
        # Resolve relative subscription_url against PANEL_BASE_URL if needed
        if base_sub.startswith("/"):
            base_sub = f"{self._settings.PANEL_BASE_URL}{base_sub}"
        singbox_url = f"{base_sub}/sing_box"

        resp = await self._request("GET", singbox_url, is_absolute_url=True, authenticated=False)
        # Existing panels expose sing-box JSON at /sing_box. Some newer panels
        # expose the subscription itself as plain or base64 VLESS/VMess links.
        # Keep the old JSON path first, then fall back to the subscription URL.
        if resp.status_code in (404, 405, 410):
            resp = await self._request("GET", base_sub, is_absolute_url=True, authenticated=False)
        resp.raise_for_status()
        try:
            data = resp.json()
            if not isinstance(data, dict):
                raise ValueError("Expected a JSON object")
        except (ValueError, json.JSONDecodeError):
            try:
                data = parse_share_subscription(resp.text)
            except ValueError:
                if resp.url.path.rstrip("/") == base_sub.rstrip("/"):
                    raise
                fallback = await self._request("GET", base_sub, is_absolute_url=True, authenticated=False)
                fallback.raise_for_status()
                try:
                    data = fallback.json()
                    if not isinstance(data, dict):
                        raise ValueError("Expected a JSON object")
                except (ValueError, json.JSONDecodeError):
                    data = parse_share_subscription(fallback.text)

        if self._redis is not None:
            await self._cache_write("setex", redis_key, ttl, json.dumps(data))
        else:
            self._mem_sub_cache[cache_key] = (time.monotonic() + ttl, data)

        return data

    def _probe_users(self) -> list[tuple[int, str]]:
        return [
            (1, self._settings.PANEL_PROBE_USER_GROUP_1),
            (6, self._settings.PANEL_PROBE_USER_GROUP_6),
            (7, self._settings.PANEL_PROBE_USER_GROUP_7),
        ]

    async def peek_probe_snapshot(self) -> tuple[list[RawProbeServer], bool, Optional[str]]:
        """
        Return the last known probe catalog from memory or Redis WITHOUT triggering
        an upstream network refresh. Used by admin overview and catalog views so
        status pages stay fast and never fabricate server availability.
        """
        refresh_ttl = max(30, self._settings.PANEL_PROBE_REFRESH_SECONDS)
        now_mono = time.monotonic()

        if self._last_good_probe_servers:
            is_stale = (now_mono - self._last_good_probe_mono) >= refresh_ttl
            return self._last_good_probe_servers, is_stale, self._last_good_probe_at

        if self._redis is not None:
            for key, stale_flag in (("pp:catalog:fresh", False), ("pp:catalog:last_good", True)):
                raw_json = await self._cache_get(key)
                if raw_json:
                    parsed = json.loads(raw_json)
                    restored = [
                        RawProbeServer(
                            group_id=item["group_id"],
                            section=item["section"],
                            raw_entry=item["raw_entry"],
                        )
                        for item in parsed.get("servers", [])
                    ]
                    return restored, stale_flag, parsed.get("updated_at")

        return [], True, None

    async def get_cached_probe_catalog(self) -> tuple[list[RawProbeServer], bool, Optional[str]]:
        """
        Return the cached probe catalog if fresh within PANEL_PROBE_REFRESH_SECONDS.
        Falls back to refresh_probe_catalog() only on cache miss or expiry so hot
        GET /v1/servers requests do not fan out to upstream panel endpoints.
        """
        refresh_ttl = max(30, self._settings.PANEL_PROBE_REFRESH_SECONDS)
        now_mono = time.monotonic()

        if self._last_good_probe_servers and (now_mono - self._last_good_probe_mono) < refresh_ttl:
            return self._last_good_probe_servers, False, self._last_good_probe_at

        if self._redis is not None:
            fresh = await self._cache_get("pp:catalog:fresh")
            if fresh:
                parsed = json.loads(fresh)
                restored = [
                    RawProbeServer(
                        group_id=item["group_id"],
                        section=item["section"],
                        raw_entry=item["raw_entry"],
                    )
                    for item in parsed.get("servers", [])
                ]
                self._last_good_probe_servers = restored
                self._last_good_probe_at = parsed.get("updated_at")
                self._last_good_probe_mono = now_mono
                return restored, False, self._last_good_probe_at

        return await self.refresh_probe_catalog()

    async def refresh_probe_catalog(self) -> tuple[list[RawProbeServer], bool, Optional[str]]:
        """
        Refresh the 3 hidden probe users (groups 1, 6, 7) to map outbound tags -> group_id -> category.
        If the panel is down or circuit breaker is open, return the last good catalog marked stale=True.
        """
        collected: list[RawProbeServer] = []
        try:
            for group_id, probe_username in self._probe_users():
                if not probe_username:
                    continue
                user_info = await self.get_user(probe_username)
                if not user_info or not user_info.get("subscription_url"):
                    continue
                sub_json = await self.fetch_singbox_subscription(
                    user_info["subscription_url"],
                    cache_key=f"probe_g{group_id}",
                )
                for section, entry in extract_proxy_entries(sub_json):
                    collected.append(RawProbeServer(group_id=group_id, section=section, raw_entry=entry))

            if collected:
                now_iso = datetime.now(timezone.utc).isoformat()
                self._last_good_probe_servers = collected
                self._last_good_probe_at = now_iso
                self._last_good_probe_mono = time.monotonic()
                if self._redis is not None:
                    serializable = [
                        {"group_id": s.group_id, "section": s.section, "raw_entry": s.raw_entry}
                        for s in collected
                    ]
                    payload_json = json.dumps({"updated_at": now_iso, "servers": serializable})
                    refresh_ttl = max(30, self._settings.PANEL_PROBE_REFRESH_SECONDS)
                    await self._cache_write("set", "pp:catalog:last_good", payload_json)
                    await self._cache_write("setex", "pp:catalog:fresh", refresh_ttl, payload_json)
                return collected, False, now_iso
        except (PanelClientError, CircuitBreakerOpenError, httpx.HTTPError) as exc:
            logger.warning("Probe catalog refresh failed; serving stale fallback (%s)", type(exc).__name__)

        # Serve last known good catalog marked stale=True
        if self._last_good_probe_servers:
            return self._last_good_probe_servers, True, self._last_good_probe_at

        if self._redis is not None:
            saved = await self._cache_get("pp:catalog:last_good")
            if saved:
                parsed = json.loads(saved)
                restored = [
                    RawProbeServer(
                        group_id=item["group_id"],
                        section=item["section"],
                        raw_entry=item["raw_entry"],
                    )
                    for item in parsed.get("servers", [])
                ]
                return restored, True, parsed.get("updated_at")

        return [], True, None
