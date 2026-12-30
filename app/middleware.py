import json
import logging
import time

from starlette.concurrency import run_in_threadpool
from starlette.datastructures import Headers, MutableHeaders
from starlette.requests import Request
from starlette.responses import JSONResponse

from app.auth_guard import cleanup_unverified_users, client_ip
from app.database import SessionLocal

logger = logging.getLogger("app.cleanup")


class RequestBodyTooLarge(Exception):
    pass


class UnverifiedCleanupMiddleware:
    def __init__(self, app, *, interval_minutes: int) -> None:
        self.app = app
        self.interval = max(interval_minutes, 1) * 60
        self.last_run = 0.0

    def _cleanup(self) -> None:
        try:
            with SessionLocal() as db:
                cleanup_unverified_users(db)
        except Exception:
            logger.exception("Unverified account cleanup failed")

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] == "http":
            now = time.monotonic()
            if now - self.last_run >= self.interval:
                self.last_run = now
                await run_in_threadpool(self._cleanup)
        await self.app(scope, receive, send)


class VisitorTrackingMiddleware:
    """Lightweight first-party request tracking (no raw IP stored)."""

    def __init__(self, app) -> None:
        self.app = app

    def _record(self, scope, status_code: int, duration_ms: int) -> None:
        try:
            from starlette.requests import Request
            from app.analytics import track_request

            request = Request(scope)
            with SessionLocal() as db:
                track_request(db, request, status_code=status_code, duration_ms=duration_ms)
        except Exception:
            logger.exception("Visitor tracking failed")

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        start = time.monotonic()
        status_code = 0

        async def capture(message):
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = int(message.get("status") or 0)
            await send(message)

        try:
            await self.app(scope, receive, capture)
        finally:
            duration_ms = int((time.monotonic() - start) * 1000)
            path = scope.get("path", "")
            if path.startswith("/api") and not path.startswith("/api/admin"):
                # record API hits in background thread to avoid slowing responses
                await run_in_threadpool(self._record, scope, status_code, duration_ms)


def _content_length(scope: dict) -> int | None:
    value = Headers(scope=scope).get("content-length")
    if value is None:
        return None
    try:
        length = int(value)
    except ValueError as exc:
        raise ValueError("Invalid Content-Length header") from exc
    if length < 0:
        raise ValueError("Invalid Content-Length header")
    return length


def _content_type(scope: dict) -> str:
    value = Headers(scope=scope).get("content-type", "")
    return value.split(";", 1)[0].strip().lower()


def _is_multipart(content_type: str) -> bool:
    return content_type.startswith("multipart/")


def _is_allowed_content_type(content_type: str) -> bool:
    if content_type in {
        "application/json",
        "application/x-www-form-urlencoded",
    }:
        return True
    if content_type.startswith("multipart/"):
        return True
    return content_type.startswith("application/") and content_type.endswith(
        ("/json", "+json")
    )


async def _send_json_error(send, status_code: int, detail: str) -> None:
    body = json.dumps({"detail": detail}).encode("utf-8")
    await send(
        {
            "type": "http.response.start",
            "status": status_code,
            "headers": [
                (b"content-type", b"application/json"),
                (b"content-length", str(len(body)).encode("ascii")),
                (b"connection", b"close"),
            ],
        }
    )
    await send({"type": "http.response.body", "body": body})


class RequestGuardMiddleware:
    def __init__(
        self,
        app,
        *,
        json_limit: int,
        multipart_limit: int,
    ) -> None:
        self.app = app
        self.json_limit = json_limit
        self.multipart_limit = multipart_limit

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http" or scope["method"] not in {
            "POST",
            "PUT",
            "PATCH",
        }:
            await self.app(scope, receive, send)
            return

        content_type = _content_type(scope)
        limit = (
            self.multipart_limit
            if _is_multipart(content_type)
            else self.json_limit
        )

        try:
            content_length = _content_length(scope)
        except ValueError:
            await _send_json_error(send, 400, "Invalid Content-Length header")
            return

        if content_length is not None and content_length > limit:
            await _send_json_error(send, 413, "Request body is too large")
            return

        transfer_encoding = Headers(scope=scope).get("transfer-encoding", "")
        has_body = bool(content_length) or bool(transfer_encoding)
        if (
            has_body
            and content_type
            and not _is_allowed_content_type(content_type)
        ):
            await _send_json_error(
                send,
                415,
                "Unsupported content type",
            )
            return

        total = 0
        response_started = False

        async def limited_receive():
            nonlocal total
            message = await receive()
            if message["type"] == "http.request":
                total += len(message.get("body", b""))
                if total > limit:
                    raise RequestBodyTooLarge
            return message

        async def tracked_send(message):
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, limited_receive, tracked_send)
        except RequestBodyTooLarge:
            if not response_started:
                await _send_json_error(send, 413, "Request body is too large")


class TrustedClientIPMiddleware:
    def __init__(
        self,
        app,
        *,
        allowed_ips: list[str],
        exempt_paths: tuple[str, ...] = (
            "/",
            "/api/health",
            "/api/billing/webhook",
            "/api/auth/oauth/google/callback",
            "/api/auth/oauth/facebook/callback",
        ),
    ) -> None:
        self.app = app
        self.enabled = bool([ip.strip() for ip in allowed_ips if ip.strip()])
        self.allowed = {ip.strip() for ip in allowed_ips if ip.strip()} | {
            "127.0.0.1",
            "::1",
            "testclient",
        }
        self.exempt_paths = exempt_paths

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http" or not self.enabled:
            await self.app(scope, receive, send)
            return
        path = scope.get("path", "")
        if path in self.exempt_paths or path.startswith("/uploads/"):
            await self.app(scope, receive, send)
            return
        client = scope.get("client")
        peer = (client[0] if client else "") or ""
        forwarded = client_ip(Request(scope))
        # Trust direct peer (e.g. local/server-side proxy) or an allowlisted forwarded IP.
        ip = peer if peer and peer not in {"", "unknown"} else forwarded
        if ip not in self.allowed and forwarded not in self.allowed:
            response = JSONResponse({"detail": "Forbidden"}, status_code=403)
            await response(scope, receive, send)
            return
        await self.app(scope, receive, send)


class SecurityHeadersMiddleware:
    def __init__(
        self,
        app,
        *,
        api_prefix: str,
        hsts: bool,
    ) -> None:
        self.app = app
        self.api_prefix = api_prefix
        self.hsts = hsts

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        path = scope.get("path", "")

        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers.setdefault("X-Content-Type-Options", "nosniff")
                headers.setdefault("X-Frame-Options", "DENY")
                headers.setdefault("Referrer-Policy", "no-referrer")
                headers.setdefault(
                    "Permissions-Policy",
                    "camera=(), microphone=(), geolocation=(), payment=()",
                )
                if path in {"/docs", "/docs/oauth2-redirect", "/redoc"}:
                    headers.setdefault(
                        "Content-Security-Policy",
                        "default-src 'none'; script-src 'unsafe-inline' https://cdn.jsdelivr.net; "
                        "style-src 'unsafe-inline' https://cdn.jsdelivr.net; "
                        "img-src data: https://fastapi.tiangolo.com https://cdn.jsdelivr.net; "
                        "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
                    )
                else:
                    headers.setdefault(
                        "Content-Security-Policy",
                        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
                    )
                if self.hsts:
                    headers.setdefault(
                        "Strict-Transport-Security",
                        "max-age=31536000; includeSubDomains",
                    )
                if path.startswith(self.api_prefix):
                    headers.setdefault("Cache-Control", "no-store")
            await send(message)

        await self.app(scope, receive, send_with_headers)
