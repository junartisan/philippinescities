import hashlib
import threading
import time
from collections import OrderedDict
from dataclasses import dataclass
from urllib.parse import parse_qsl, urlencode

from starlette.datastructures import Headers, MutableHeaders


@dataclass(frozen=True)
class CachedResponse:
    status: int
    headers: tuple[tuple[bytes, bytes], ...]
    body: bytes
    etag: str
    expires_at: float


class ResponseCache:
    def __init__(self, *, ttl_seconds: int, max_entries: int, max_item_bytes: int) -> None:
        self.ttl_seconds = max(ttl_seconds, 1)
        self.max_entries = max(max_entries, 1)
        self.max_item_bytes = max(max_item_bytes, 1)
        self._entries: OrderedDict[str, CachedResponse] = OrderedDict()
        self._generation = 0
        self._lock = threading.Lock()

    def get(self, key: str, *, now: float | None = None) -> CachedResponse | None:
        current = now if now is not None else time.monotonic()
        with self._lock:
            entry = self._entries.get(key)
            if entry is None:
                return None
            if entry.expires_at <= current:
                self._entries.pop(key, None)
                return None
            self._entries.move_to_end(key)
            return entry

    @property
    def generation(self) -> int:
        with self._lock:
            return self._generation

    def set(
        self,
        key: str,
        entry: CachedResponse,
        *,
        expected_generation: int | None = None,
    ) -> None:
        if len(entry.body) > self.max_item_bytes:
            return
        with self._lock:
            if expected_generation is not None and expected_generation != self._generation:
                return
            self._entries[key] = entry
            self._entries.move_to_end(key)
            now = time.monotonic()
            while self._entries:
                oldest_key, oldest = next(iter(self._entries.items()))
                if oldest.expires_at <= now or len(self._entries) > self.max_entries:
                    self._entries.pop(oldest_key, None)
                else:
                    break

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()
            self._generation += 1

    def __len__(self) -> int:
        with self._lock:
            return len(self._entries)


def canonical_cache_key(scope: dict) -> str:
    query = urlencode(sorted(parse_qsl(scope.get("query_string", b"").decode("latin-1"))))
    path = scope.get("path", "")
    host = Headers(scope=scope).get("host", "")
    return f"{scope.get('method', 'GET')} {host}{path}?{query}"


def matches_etag(header: str | None, etag: str) -> bool:
    if not header:
        return False
    if header.strip() == "*":
        return True
    return any(candidate.strip() == etag for candidate in header.split(","))


def _cache_control(ttl_seconds: int) -> str:
    return f"public, max-age={ttl_seconds}, stale-while-revalidate={ttl_seconds}"


class ResponseCacheMiddleware:
    def __init__(
        self,
        app,
        *,
        enabled: bool,
        api_prefix: str,
        ttl_seconds: int,
        max_entries: int,
        max_item_bytes: int,
        excluded_prefixes: tuple[str, ...] = (),
    ) -> None:
        self.app = app
        self.enabled = enabled
        self.api_prefix = api_prefix
        self.excluded_prefixes = tuple(
            f"{api_prefix}{prefix}" for prefix in excluded_prefixes
        )
        self.cache = ResponseCache(
            ttl_seconds=ttl_seconds,
            max_entries=max_entries,
            max_item_bytes=max_item_bytes,
        )

    def _is_cacheable_request(self, scope: dict, headers: Headers) -> bool:
        if not self.enabled:
            return False
        if scope.get("method") != "GET":
            return False
        path = scope.get("path", "")
        if not path.startswith(self.api_prefix):
            return False
        if any(path.startswith(prefix) for prefix in self.excluded_prefixes):
            return False
        if headers.get("authorization") or headers.get("cookie"):
            return False
        return True

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http" or not self.enabled:
            await self.app(scope, receive, send)
            return

        path = scope.get("path", "")
        method = scope.get("method", "GET")
        if method in {"POST", "PUT", "PATCH", "DELETE"} and path.startswith(
            self.api_prefix
        ):
            await self.app(scope, receive, send)
            self.cache.clear()
            return

        headers = Headers(scope=scope)
        if not self._is_cacheable_request(scope, headers):
            await self.app(scope, receive, send)
            return

        key = canonical_cache_key(scope)
        generation = self.cache.generation
        cached = self.cache.get(key)
        if cached is not None:
            if matches_etag(headers.get("if-none-match"), cached.etag):
                await self._send(
                    send,
                    status=304,
                    headers=cached.headers,
                    body=b"",
                    extra={"etag": cached.etag, "x-cache": "HIT"},
                )
                return
            await self._send(
                send,
                status=cached.status,
                headers=cached.headers,
                body=cached.body,
                extra={"etag": cached.etag, "x-cache": "HIT"},
            )
            return

        start_message: dict | None = None
        body_parts: list[bytes] = []
        buffering = False

        async def capture_send(message):
            nonlocal start_message, buffering
            if message["type"] == "http.response.start":
                response_headers = Headers(scope=message)
                content_type = response_headers.get("content-type", "")
                content_length = response_headers.get("content-length")
                try:
                    fits_content_length = (
                        content_length is None
                        or int(content_length) <= self.cache.max_item_bytes
                    )
                except ValueError:
                    fits_content_length = False
                should_cache = (
                    message["status"] == 200
                    and "application/json" in content_type
                    and "no-store" not in response_headers.get("cache-control", "")
                    and "set-cookie" not in response_headers
                    and fits_content_length
                )
                if should_cache:
                    start_message = message
                    buffering = True
                    return
                await send(message)
                return

            if message["type"] == "http.response.body":
                body = message.get("body", b"")
                if buffering:
                    body_parts.append(body)
                    if sum(len(part) for part in body_parts) > self.cache.max_item_bytes:
                        buffering = False
                        if start_message is not None:
                            await send(start_message)
                            start_message = None
                        for part in body_parts:
                            await send({"type": "http.response.body", "body": part})
                        body_parts.clear()
                    elif message.get("more_body", False):
                        return
                    else:
                        await self._finish_buffered(
                            send,
                            key,
                            generation,
                            start_message,
                            b"".join(body_parts),
                        )
                        start_message = None
                        body_parts.clear()
                    return
                await send(message)
                return

            await send(message)

        await self.app(scope, receive, capture_send)

    async def _finish_buffered(
        self,
        send,
        key: str,
        generation: int,
        start_message: dict | None,
        body: bytes,
    ) -> None:
        if start_message is None:
            return
        if len(body) > self.cache.max_item_bytes:
            await send(start_message)
            await send({"type": "http.response.body", "body": body})
            return
        etag = f'W/"{hashlib.sha256(body).hexdigest()[:32]}"'
        message = {
            "type": "http.response.start",
            "status": start_message["status"],
            "headers": list(start_message.get("headers", [])),
        }
        mutable = MutableHeaders(scope=message)
        mutable["etag"] = etag
        mutable["cache-control"] = _cache_control(self.cache.ttl_seconds)
        mutable["x-cache"] = "MISS"
        entry = CachedResponse(
            status=message["status"],
            headers=tuple(message["headers"]),
            body=body,
            etag=etag,
            expires_at=time.monotonic() + self.cache.ttl_seconds,
        )
        self.cache.set(key, entry, expected_generation=generation)
        await send(message)
        await send({"type": "http.response.body", "body": body})

    async def _send(
        self,
        send,
        *,
        status: int,
        headers: tuple[tuple[bytes, bytes], ...],
        body: bytes,
        extra: dict[str, str],
    ) -> None:
        message = {
            "type": "http.response.start",
            "status": status,
            "headers": list(headers),
        }
        mutable = MutableHeaders(scope=message)
        for key, value in extra.items():
            mutable[key] = value
        if status == 304:
            for header in ("content-length", "content-type"):
                if header in mutable:
                    del mutable[header]
        await send(message)
        await send({"type": "http.response.body", "body": body})
