from __future__ import annotations

import time
from typing import Any, Optional


class RateLimitBackendUnavailable(RuntimeError):
    """Raised when shared Redis rate-limit state cannot be reached."""


class RateLimitExceeded(RuntimeError):
    def __init__(self, retry_after_seconds: int) -> None:
        super().__init__("Too many requests")
        self.retry_after_seconds = retry_after_seconds


class RateLimiter:
    """Sliding-window rate limiter backed by Redis with in-memory fallback for tests."""

    def __init__(self, redis_client: Any = None) -> None:
        self._redis = redis_client
        self._mem_windows: dict[str, list[float]] = {}

    async def hit(self, key: str, limit: int, window_seconds: int) -> None:
        now = time.time()
        window_start = now - window_seconds

        if self._redis is not None:
            redis_key = f"pp:rl:{key}"
            member = f"{now}:{time.monotonic_ns()}"
            pipe = self._redis.pipeline()
            pipe.zremrangebyscore(redis_key, 0, window_start)
            pipe.zadd(redis_key, {member: now})
            pipe.zcard(redis_key)
            pipe.expire(redis_key, window_seconds + 5)
            try:
                results = await pipe.execute()
                total_count = int(results[2])
                if total_count > limit:
                    await self._redis.zrem(redis_key, member)
                    oldest = await self._redis.zrange(redis_key, 0, 0, withscores=True)
                    if oldest:
                        oldest_ts = float(oldest[0][1])
                        retry_after = max(1, int(window_seconds - (now - oldest_ts)))
                    else:
                        retry_after = max(1, window_seconds)
                    raise RateLimitExceeded(retry_after_seconds=retry_after)
                return
            except RateLimitExceeded:
                raise
            except Exception as exc:
                # Never silently switch to per-process limits in a multi-worker
                # deployment: that makes rate limits trivially bypassable. Return a
                # controlled 503 and keep shared state required until Redis recovers.
                raise RateLimitBackendUnavailable("Shared rate-limit store unavailable") from exc

        # In-memory fallback (unit/integration tests)
        entries = [t for t in self._mem_windows.get(key, []) if t > window_start]
        if len(entries) >= limit:
            oldest = entries[0]
            retry_after = max(1, int(window_seconds - (now - oldest)))
            raise RateLimitExceeded(retry_after_seconds=retry_after)
        entries.append(now)
        self._mem_windows[key] = entries

    async def set_nonce(self, nonce: str, ttl_seconds: int = 300) -> None:
        if self._redis is not None:
            try:
                await self._redis.setex(f"pp:nonce:{nonce}", ttl_seconds, "1")
            except Exception as exc:
                raise RateLimitBackendUnavailable("Shared rate-limit store unavailable") from exc
        else:
            self._mem_windows[f"nonce:{nonce}"] = [time.time() + ttl_seconds]

    async def consume_nonce(self, nonce: str) -> bool:
        if self._redis is not None:
            try:
                deleted = await self._redis.delete(f"pp:nonce:{nonce}")
                return bool(deleted)
            except Exception as exc:
                raise RateLimitBackendUnavailable("Shared rate-limit store unavailable") from exc
        exp = self._mem_windows.pop(f"nonce:{nonce}", None)
        return bool(exp and exp[0] > time.time())

    def reset_memory(self) -> None:
        self._mem_windows.clear()
