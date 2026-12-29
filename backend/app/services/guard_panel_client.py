from __future__ import annotations

import json
import logging
import time
from datetime import datetime, timezone
from typing import Any, Optional
from urllib.parse import quote

import httpx

from app.core.config import Settings
from app.services.normalizer import (
    BASE_GROUP_ID,
    VALID_GROUP_IDS,
    RawProbeServer,
    group_id_from_metadata,
    parse_share_subscription,
)
from app.services.panel_client import PanelClientError

logger = logging.getLogger(__name__)


class GuardPanelClient:
    """Adapter for ErfJab Guard's service-based subscription API.

    This intentionally implements the same small interface consumed by the
    provisioning and catalog routes as the PasarGuard PanelClient.
    """

    provider = "guard"

    def __init__(
        self,
        settings: Settings,
        redis_client: Any = None,
        transport: Optional[httpx.AsyncBaseTransport] = None,
    ) -> None:
        self._settings = settings
        self._redis = redis_client
        self._http = httpx.AsyncClient(
            base_url=settings.PANEL_BASE_URL.rstrip("/"),
            headers={"X-API-Key": settings.PANEL_API_KEY, "Accept": "application/json"},
            timeout=20,
            transport=transport,
        )
        self._mem_user_cache: dict[str, tuple[float, Optional[dict[str, Any]]]] = {}
        self._mem_sub_cache: dict[str, tuple[float, dict[str, Any]]] = {}
        self._circuit_state = "closed"

    @property
    def circuit_state(self) -> str:
        return self._circuit_state

    async def close(self) -> None:
        await self._http.aclose()

    async def _request(self, method: str, path: str, **kwargs: Any) -> Any:
        try:
            response = await self._http.request(method, path, **kwargs)
            content_type = response.headers.get("content-type", "").lower()
            if response.is_error:
                self._circuit_state = "open" if response.status_code >= 500 else "closed"
                logger.warning(
                    "Guard API rejected method=%s path=%s status=%s",
                    method, path, response.status_code,
                )
                raise PanelClientError(f"Guard API {method} {path} returned HTTP {response.status_code}")
            if method.upper() in {"POST", "PUT"} and path == "/api/subscriptions":
                logger.info("Guard subscription write accepted method=%s status=%s", method, response.status_code)
            if "json" not in content_type:
                raise PanelClientError(f"Guard API {method} {path} returned a non-JSON response")
            self._circuit_state = "closed"
            return response.json()
        except httpx.HTTPError as exc:
            self._circuit_state = "open"
            raise PanelClientError(f"Guard API {method} {path} is unavailable") from exc

    async def _cache_get(self, key: str) -> Any:
        if self._redis is None:
            return None
        try:
            return await self._redis.get(key)
        except Exception:
            return None

    async def _cache_write(self, key: str, value: str, ttl: int) -> None:
        if self._redis is not None:
            try:
                await self._redis.setex(key, ttl, value)
            except Exception:
                pass

    async def _invalidate(self, username: str) -> None:
        self._mem_user_cache.pop(username, None)
        for key in (f"pp:panel_user:{username}", f"pp:sub:user_{username}"):
            if self._redis is not None:
                try:
                    await self._redis.delete(key)
                except Exception:
                    pass

    async def get_system_status(self) -> dict[str, Any]:
        services = await self.get_groups_simple()
        return {"provider": "guard", "status": "ok", "service_count": len(services)}

    async def get_groups_simple(self) -> list[dict[str, Any]]:
        data = await self._request("GET", "/api/services", params={"limit": 100})
        items = data.get("items", []) if isinstance(data, dict) else []
        return [
            {"id": item.get("id"), "name": item.get("name"), "enabled": True}
            for item in items if isinstance(item, dict)
        ]

    async def _service_ids(self, *, reset_daily: bool) -> list[int]:
        service_name = (
            self._settings.GUARD_TRIAL_SERVICE_NAME
            if reset_daily else self._settings.GUARD_PAID_SERVICE_NAME
        ).strip()
        fallback_id = (
            self._settings.GUARD_TRIAL_SERVICE_ID
            if reset_daily else self._settings.GUARD_PAID_SERVICE_ID
        )
        if service_name:
            data = await self._request("GET", "/api/services", params={"limit": 100})
            items = data.get("items", []) if isinstance(data, dict) else []
            matches = [
                item for item in items
                if isinstance(item, dict)
                and str(item.get("name", "")).strip().casefold() == service_name.casefold()
                and str(item.get("id", "")).isdigit()
            ]
            if len(matches) != 1:
                raise PanelClientError(
                    f"Guard service name '{service_name}' must match exactly one service"
                )
            return [int(matches[0]["id"])]
        if fallback_id <= 0:
            raise PanelClientError("Guard service IDs must be configured as positive integers")
        return [fallback_id]

    @staticmethod
    def _expiry_timestamp(expire: datetime) -> int:
        if expire.tzinfo is None:
            expire = expire.replace(tzinfo=timezone.utc)
        return int(expire.astimezone(timezone.utc).timestamp())

    @staticmethod
    def _subscription_url(username: str) -> str:
        # Internal encrypted marker: actual links are fetched through Guard's
        # authenticated /api/subscriptions/{username}/links endpoint.
        return f"guard+links://{quote(username, safe='')}"

    async def _links_config(self, username: str) -> dict[str, Any]:
        data = await self._request(
            "GET", f"/api/subscriptions/{quote(username, safe='')}/links"
        )
        links = data.get("links", []) if isinstance(data, dict) else []
        parsed_outbounds: list[dict[str, Any]] = []
        for item in links:
            if not isinstance(item, dict) or not isinstance(item.get("link"), str):
                continue
            try:
                parsed = parse_share_subscription(item["link"])
            except ValueError:
                continue
            # Guard reports which service produced each link. That id is the only
            # provenance we trust for group attribution — never the display label.
            raw_service = item.get("service_id", item.get("service"))
            service_id: Optional[int] = None
            if isinstance(raw_service, bool):
                raw_service = None
            if isinstance(raw_service, int):
                service_id = raw_service
            elif isinstance(raw_service, str) and raw_service.isdigit():
                service_id = int(raw_service)
            elif isinstance(raw_service, dict):
                inner = raw_service.get("id")
                if isinstance(inner, int) and not isinstance(inner, bool):
                    service_id = inner
            for outbound in parsed.get("outbounds", []):
                label = str(item.get("label") or item.get("link_name") or "").strip()
                if label:
                    outbound["tag"] = label
                if service_id is not None:
                    outbound["pp_service_id"] = service_id
                else:
                    # Guard builds on an older response shape that omits per-link service
                    # ids. Recorded explicitly so attribution can fall back to the base
                    # group *and report that it did*, instead of inventing a group.
                    outbound["pp_service_provenance"] = "unknown"
                parsed_outbounds.append(outbound)
        if not parsed_outbounds:
            raise PanelClientError("Guard returned no supported VLESS/VMess links for the subscription")
        return {"outbounds": parsed_outbounds}

    @property
    def _managed_service_ids(self) -> set[int]:
        """Service ids Persia Ping itself assigns, so their group is known by configuration."""
        ids: set[int] = set()
        for raw in (
            getattr(self._settings, "GUARD_TRIAL_SERVICE_ID", 0),
            getattr(self._settings, "GUARD_PAID_SERVICE_ID", 0),
        ):
            try:
                value = int(raw)
            except (TypeError, ValueError):
                continue
            if value > 0:
                ids.add(value)
        return ids

    @property
    def _service_group_map(self) -> dict[int, int]:
        """Parse ``GUARD_SERVICE_GROUPS`` ("9:7,12:6") into a service -> group table."""
        cached = getattr(self, "_service_group_map_cache", None)
        if cached is not None:
            return cached
        mapping: dict[int, int] = {}
        for chunk in str(getattr(self._settings, "GUARD_SERVICE_GROUPS", "") or "").split(","):
            pair = chunk.strip()
            if not pair or ":" not in pair:
                continue
            left, _, right = pair.partition(":")
            try:
                service_id = int(left.strip())
                group_id = int(right.strip())
            except ValueError:
                continue
            if service_id > 0 and group_id in VALID_GROUP_IDS:
                mapping[service_id] = group_id
        self._service_group_map_cache = mapping
        return mapping

    def group_id_for_entry(self, entry: dict[str, Any]) -> Optional[int]:
        """Attribute a Guard link to a group using service metadata only.

        Returns None (never a guess) when the link's service is not one Persia Ping
        manages and is not explicitly mapped, so the caller drops it as UNMAPPED_GROUP.
        """
        explicit = group_id_from_metadata(entry)
        if explicit is not None:
            return explicit
        service_id = entry.get("pp_service_id")
        if service_id is None:
            # No provenance at all (older Guard response shape). These links still came
            # from this user's own Persia Ping subscription, so the least-privilege label
            # is the base group — and it is never group 6/7, which require an explicit
            # GUARD_SERVICE_GROUPS entry.
            return BASE_GROUP_ID if entry.get("pp_service_provenance") == "unknown" else None
        if not isinstance(service_id, int) or isinstance(service_id, bool):
            return None
        mapped = self._service_group_map.get(service_id)
        if mapped is not None:
            return mapped
        # A Persia Ping-managed service carries the base group; paid-only groups are
        # reachable only through an explicit GUARD_SERVICE_GROUPS entry.
        return BASE_GROUP_ID if service_id in self._managed_service_ids else None


    async def get_user(self, username: str, *, use_cache: bool = True) -> Optional[dict[str, Any]]:
        ttl = max(10, self._settings.PANEL_SUB_CACHE_SECONDS)
        key = f"pp:panel_user:{username}"
        if use_cache:
            cached = await self._cache_get(key)
            if cached is not None:
                try:
                    parsed = json.loads(cached)
                    return None if parsed == "__NONE__" else parsed
                except (ValueError, TypeError):
                    pass
            mem = self._mem_user_cache.get(username)
            if mem and mem[0] > time.monotonic():
                return mem[1]
        data = await self._request(
            "GET", "/api/subscriptions", params={"usernames": username, "limit": 100}
        )
        items = data.get("items", []) if isinstance(data, dict) else []
        result = next((dict(item) for item in items if item.get("username") == username), None)
        if result is not None:
            result["subscription_url"] = self._subscription_url(username)
            result["status"] = "active" if result.get("enabled", True) else "disabled"
        if use_cache:
            serialized = json.dumps(result if result is not None else "__NONE__")
            await self._cache_write(key, serialized, ttl)
            self._mem_user_cache[username] = (time.monotonic() + ttl, result)
        return result

    async def create_user(
        self,
        *, username: str, data_limit_bytes: Optional[int], expire: datetime,
        group_ids: list[int], reset_daily: bool = False,
    ) -> dict[str, Any]:
        payload = [{
            "username": username,
            "limit_usage": 0 if data_limit_bytes is None else int(data_limit_bytes),
            "limit_expire": self._expiry_timestamp(expire),
            "services": await self._service_ids(reset_daily=reset_daily),
            "note": "Persia Ping managed subscription",
        }]
        try:
            result = await self._request("POST", "/api/subscriptions", json=payload)
            user = result[0] if isinstance(result, list) and result else result
        except Exception:
            user = await self.get_user(username, use_cache=False)
            if user is None:
                raise
            return await self.modify_user(
                username=username, data_limit_bytes=data_limit_bytes, expire=expire,
                group_ids=group_ids, status="active", reset_daily=reset_daily,
            )
        await self._invalidate(username)
        if not isinstance(user, dict):
            raise PanelClientError("Guard create-subscription response was not an object")
        return {**user, "subscription_url": self._subscription_url(username), "status": "active"}

    async def modify_user(
        self, *, username: str, data_limit_bytes: Optional[int], expire: datetime,
        group_ids: list[int], status: str = "active", reset_daily: bool = False,
    ) -> dict[str, Any]:
        current = await self.get_user(username, use_cache=False)
        if current is None:
            if status != "active":
                raise PanelClientError("Guard subscription does not exist; refusing to recreate a disabled account")
            # A persisted Persia Ping PanelAccount may predate switching providers.
            # Recreate it on Guard during an explicit admin sync / entitlement update.
            return await self.create_user(
                username=username,
                data_limit_bytes=data_limit_bytes,
                expire=expire,
                group_ids=group_ids,
                reset_daily=reset_daily,
            )
        enabled = status == "active"
        # For status-only operations preserve the assigned service. For ordinary
        # entitlement updates choose the configured trial or paid service.
        services = current.get("services") or await self._service_ids(reset_daily=reset_daily)
        if enabled:
            services = await self._service_ids(reset_daily=reset_daily)
        result = await self._request("PUT", "/api/subscriptions", json={
            "usernames": [username],
            "enabled": enabled,
            "limit_usage": 0 if data_limit_bytes is None else int(data_limit_bytes),
            "limit_expire": self._expiry_timestamp(expire),
            "services": services,
        })
        await self._invalidate(username)
        user = result[0] if isinstance(result, list) and result else current
        return {**user, "subscription_url": self._subscription_url(username), "status": "active" if enabled else "disabled"}

    async def revoke_user_subscription(self, username: str) -> dict[str, Any]:
        result = await self._request(
            "POST", "/api/subscriptions/revoke", json={"usernames": [username]}
        )
        await self._invalidate(username)
        user = result[0] if isinstance(result, list) and result else {"username": username}
        return {**user, "subscription_url": self._subscription_url(username)}

    async def delete_user(self, username: str) -> None:
        await self._request("DELETE", "/api/subscriptions", json={"usernames": [username]})
        await self._invalidate(username)

    async def reset_user_usage(self, username: str) -> None:
        await self._request("POST", "/api/subscriptions/reset", json={"usernames": [username]})

    async def reset_users_usage(self, usernames: list[str]) -> None:
        # Guard bulk operations cap each request at ten usernames.
        for start in range(0, len(usernames), 10):
            batch = usernames[start:start + 10]
            if batch:
                await self._request("POST", "/api/subscriptions/reset", json={"usernames": batch})

    async def fetch_singbox_subscription(self, subscription_url: str, cache_key: str) -> dict[str, Any]:
        ttl = max(10, self._settings.PANEL_SUB_CACHE_SECONDS)
        cache_key_full = f"pp:sub:{cache_key}"
        cached = await self._cache_get(cache_key_full)
        if cached:
            try:
                return json.loads(cached)
            except (ValueError, TypeError):
                pass
        mem = self._mem_sub_cache.get(cache_key)
        if mem and mem[0] > time.monotonic():
            return mem[1]
        prefix = "guard+links://"
        if not subscription_url.startswith(prefix):
            raise PanelClientError("Invalid internal Guard subscription reference")
        username = subscription_url[len(prefix):]
        config = await self._links_config(username)
        await self._cache_write(cache_key_full, json.dumps(config), ttl)
        self._mem_sub_cache[cache_key] = (time.monotonic() + ttl, config)
        return config

    async def peek_probe_snapshot(self) -> tuple[list[RawProbeServer], bool, Optional[str]]:
        return [], False, None

    async def get_cached_probe_catalog(self) -> tuple[list[RawProbeServer], bool, Optional[str]]:
        # Guard subscriptions are per-user and have no shared probe-user endpoint.
        return [], False, None

    async def refresh_probe_catalog(self) -> tuple[list[RawProbeServer], bool, Optional[str]]:
        return [], False, datetime.now(timezone.utc).isoformat()

    def group_id_for_tag(self, tag: str) -> Optional[int]:
        """Deprecated name-based hook, kept only to fail closed.

        Group attribution must come from panel metadata (see ``group_id_for_entry``).
        Substring matching on a display label used to label any node containing
        "game" as Gaming group 7 — and everything else as group 1 — which leaked
        paid-only capacity to trial accounts and mislabelled unknown nodes.
        """
        _ = tag
        return None
